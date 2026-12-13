# Auto Reshape DLMM — Bid-Ask Flip Bot

A production-oriented automation bot for the **Bid-Ask Flip** strategy on
[Meteora DLMM](https://docs.meteora.ag) (Solana). It manages multi-wallet,
multi-position liquidity with automatic flipping, a Telegram control plane,
and a minimalist monochrome dashboard.

> **Not financial advice.** This is infrastructure for a manual strategy. Run in
> dry-run on **devnet** first, review every transaction, and understand the
> risks before enabling live trading.

---

## Strategy

1. **Open** a single-sided SOL position in a Bid-Ask shape.
2. **Monitor** the active bin / price.
3. **Flip** when:
   - price dumps ≈ `flipPct%` from entry (default 14.5%), or
   - the active bin moves ≥ `flipBins` bins (default 14, i.e. ~14% on a
     `binStep=100` pool), or
   - the position is fully converted to the token (quote) side.
4. **Flip behavior** (never closes / re-opens a position):
   - withdraw **only** the token (quote/Y) side via `removeLiquidity` over the
     Y-bearing bins,
   - leave any SOL (base/X) side in place,
   - re-add the withdrawn tokens back into the **same** position with
     `addLiquidityByStrategy` (BidAsk, single-sided Y) to restore the shape.

Take-profit (+10%) and optional trailing stop-loss (−10%) close the position
with full withdraw + fee claim + close.

---

## Architecture

```
packages/
├── core/         Shared library: types, config, encryption, state, Solana + DLMM service
├── bot/          Telegram bot (grammY), monitor loop, REST API (Express)
└── dashboard/    Next.js monochrome TUI-style dashboard
```

- **`core`** — AES-256-GCM key encryption, file-backed state store, DLMM SDK
  wrappers (`open` / `flip` / `close` / `claim`).
- **`bot`** — grammY bot with conversations + inline keyboards, continuous
  monitor with per-position locks and cooldowns, and a local REST API.
- **`dashboard`** — reads/writes the bot REST API through a Next.js BFF proxy.

## Stack

- TypeScript + Node.js (≥20), npm workspaces
- [`@meteora-ag/dlmm`](https://www.npmjs.com/package/@meteora-ag/dlmm) official SDK
- `@solana/web3.js` + `@coral-xyz/anchor` + `@solana/spl-token`
- `grammY` + `@grammyjs/conversations`
- Next.js 15 + Tailwind (monochrome TUI aesthetic)

---

## Setup

```bash
npm install --include=dev
# (use --include=dev so devDependencies like tsx/tailwind are always installed,
#  even if the shell exports NODE_ENV=production)

cp .env.example .env
# edit .env — set RPC_URL, TELEGRAM_BOT_TOKEN, ALLOWED_USER_IDS, ENCRYPTION_PASSWORD
```

### Run

```bash
# terminal 1 — bot + monitor + REST API (builds core first)
npm run dev:bot

# terminal 2 — dashboard
npm run dev:dashboard
```

- Bot REST API: `http://127.0.0.1:3001`
- Dashboard: `http://localhost:3000`

State is persisted under `./data` (config, wallets, positions, activity).

---

## Environment

| Var | Description |
| --- | --- |
| `RPC_URL` | Solana RPC endpoint (use a dedicated RPC for production) |
| `CLUSTER` | `mainnet-beta` (default) or `devnet` |
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather |
| `ALLOWED_USER_IDS` | Comma-separated numeric Telegram user IDs allowed to control the bot |
| `ENCRYPTION_PASSWORD` | Master password used to derive the AES-256-GCM key |
| `API_PORT` | Local REST API port (default `3001`) |
| `DASHBOARD_URL` | Dashboard URL (default `http://localhost:3000`) |

Wallet private keys are encrypted **at rest** with AES-256-GCM using a key
derived from `ENCRYPTION_PASSWORD` via scrypt. Keep the password safe — losing
it means losing access to stored wallets.

---

## Telegram

Commands (registered via `setMyCommands`): `/start`, `/menu`, `/status`,
`/wallets`, `/positions`, `/open`, `/config`, `/stop`, `/help`.

- Guided flows for create / import (private key or seed phrase) / rename /
  export / delete wallets, open position, and edit parameters.
- Strong confirmations for export, delete, close, flip, and emergency stop.
- WIB (`Asia/Jakarta`) timestamps in notifications.

---

## Dashboard

Minimalist monochrome, terminal/TUI-inspired:

- Overview cards + price sparkline + activity feed
- Positions table with flip / close / pause actions and open form
- Wallet management with export/delete confirmations
- Settings (safety controls + strategy parameters)

---

## Safety & operations

- **Dry-run** (default `true`) simulates every transaction instead of sending.
- **Emergency stop** pauses all automated actions (manual controls still work).
- Per-position locks prevent concurrent flips/close.
- Flip cooldown + safety buffer on re-add to avoid insufficient-balance errors.
- Activity log for full audit trail.

### Recommended first run

1. Set `CLUSTER=devnet` and leave `dryRun: true`.
2. Import a devnet-funded wallet.
3. Set a devnet DLMM pool in `defaultPoolAddress`.
4. Open a tiny position and verify flip/close behavior on-chain.

When you switch to mainnet, re-verify every transaction, use a dedicated RPC,
and keep `dryRun: true` until you have confidence in the flow.

---

## Notes

- Single-sided deposits use the SDK's imbalanced strategy (`singleSidedX`),
  so the initial SOL is placed on the ask side; the flip loop re-adds the quote
  side over market cycles.
- The local REST API binds to `127.0.0.1`. Do **not** expose it publicly; the
  dashboard proxies it through the Next.js BFF.
