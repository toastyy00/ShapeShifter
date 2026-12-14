import { Bot, Context, InlineKeyboard, session } from "grammy";
import {
  conversations,
  createConversation,
  type Conversation,
  type ConversationFlavor,
} from "@grammyjs/conversations";
import { PublicKey } from "@solana/web3.js";
import {
  discoverPoolsByToken,
  getSolBalance,
  NATIVE_SOL_MINT,
  wib,
  type BotConfig,
  type DiscoveredPool,
  type PoolDiscovery,
  type Position,
  type Wallet,
} from "@autoreshape/core";
import type { App } from "./app.js";
import { buildOverview } from "./overview.js";
import {
  openPosition,
  flipPosition,
  closePosition,
  setPositionPaused,
  setPositionAutoFlip,
  setPositionRisk,
  isAutoFlipEnabled,
} from "./actions.js";
import { fmtAmount, fmtCompact, fmtNum, fmtPct, fmtSignatures, fmtUsd, short } from "./format.js";

export type BotContext = Context & ConversationFlavor;

const pendingRename = new Map<number, string>();

async function walletSol(app: App, address: string): Promise<number> {
  try {
    return await getSolBalance(app.connection, new PublicKey(address));
  } catch {
    return 0;
  }
}

function poolListMessage(discovery: PoolDiscovery): string {
  const { token, pools } = discovery;
  const lines = [`<b>${token.symbol}</b> · ${pools.length} SOL pool${pools.length === 1 ? "" : "s"}`, ""];
  pools.forEach((p, i) => {
    const star = p.recommended ? "⭐ " : "";
    lines.push(
      `${i + 1}. ${star}<b>${p.name}</b> · fee <code>${p.baseFeePct}%</code> · bin <code>${p.binStep}</code>`,
      `   TVL <code>${fmtUsd(p.tvl)}</code> · Vol24h <code>${fmtUsd(p.volume24h)}</code> · Fees <code>${fmtUsd(p.totalFees)}</code>`,
    );
  });
  lines.push("", "Pick a pool (⭐ = recommended):");
  return lines.join("\n");
}

function auth(app: App) {
  return async (ctx: BotContext, next: () => Promise<void>) => {
    const id = ctx.from?.id;
    if (app.env.allowedUserIds.length > 0 && (!id || !app.env.allowedUserIds.includes(id))) {
      await ctx.reply("Unauthorized.");
      return;
    }
    await next();
  };
}

async function askText(conversation: Conversation<BotContext>): Promise<string> {
  const ctx = await conversation.waitFor("message:text");
  return (ctx.message?.text ?? "").trim();
}

function menuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("Status", "status")
    .text("Wallets", "wallets")
    .row()
    .text("Positions", "positions")
    .text("Open position", "open:start")
    .row()
    .text("Settings", "settings")
    .text("Emergency stop", "stop:toggle");
}

function walletKeyboard(wallet: Wallet): InlineKeyboard {
  return new InlineKeyboard()
    .text("Rename", `wallet:${wallet.id}:rename`)
    .text("Export", `wallet:${wallet.id}:export`)
    .row()
    .text("Delete", `wallet:${wallet.id}:delete`)
    .row()
    .text("Back", "wallets");
}

function positionKeyboard(position: Position): InlineKeyboard {
  const pause = position.status === "paused" ? "Resume" : "Pause";
  const pauseAction =
    position.status === "paused" ? `pos:${position.id}:resume` : `pos:${position.id}:pause`;
  const auto = `Auto-flip: ${isAutoFlipEnabled(position) ? "ON" : "OFF"}`;
  const tp = `TP: ${position.takeProfitEnabled === true ? "ON" : "OFF"}`;
  const sl = `SL: ${position.stopLossEnabled === true ? "ON" : "OFF"}`;
  return new InlineKeyboard()
    .text("Flip now", `pos:${position.id}:flip`)
    .text("Close", `pos:${position.id}:close`)
    .row()
    .text(pause, pauseAction)
    .text(auto, `pos:${position.id}:autoflip`)
    .row()
    .text(tp, `pos:${position.id}:tp`)
    .text(sl, `pos:${position.id}:sl`)
    .row()
    .text("Back", "positions");
}

function positionInfoText(position: Position): string {
  return (
    `<b>${position.name}</b>\n` +
    `Status: <code>${position.status}</code> · flips <code>${position.flips}</code>\n` +
    `Pool: <code>${short(position.poolAddress, 8, 8)}</code>\n` +
    `Auto-flip: <code>${isAutoFlipEnabled(position) ? "ON" : "OFF"}</code>` +
    ` · TP: <code>${position.takeProfitEnabled === true ? "ON" : "OFF"}</code>` +
    ` · SL: <code>${position.stopLossEnabled === true ? "ON" : "OFF"}</code>`
  );
}

function settingsKeyboard(app: App): InlineKeyboard {
  const cfg = app.config;
  return new InlineKeyboard()
    .text(`Dry-run: ${cfg.dryRun ? "ON" : "OFF"}`, "config:dryn:toggle")
    .text(`Stop: ${cfg.emergencyStop ? "ON" : "OFF"}`, "stop:toggle")
    .row()
    .text("Edit parameters", "config:edit")
    .row()
    .text("Back", "menu");
}

async function statusMessage(app: App): Promise<string> {
  const overview = await buildOverview(app);
  const c = overview.config;
  const lines: string[] = [
    `<b>Status</b> <code>${wib()}</code>`,
    ``,
    `Wallets: <b>${overview.totals.wallets}</b>`,
    `Balance: <b>${fmtCompact(overview.totals.totalSol)} SOL</b>`,
    `Active positions: <b>${overview.totals.activePositions}</b>`,
    `Total flips: <b>${overview.totals.totalFlips}</b>`,
    `Dry-run: <code>${c.dryRun ? "ON" : "OFF"}</code>`,
    `Emergency stop: <code>${c.emergencyStop ? "ON" : "OFF"}</code>`,
  ];

  if (overview.positions.length > 0) {
    lines.push(``, `<b>Positions</b>`);
    for (const snap of overview.positions) {
      const status = snap.position.status === "active" ? "active" : snap.position.status === "paused" ? "paused" : "closed";
      lines.push(
        `• <b>${snap.position.name}</b> (${status})`,
        `  price <code>${fmtNum(snap.activePrice, 4)}</code> (PnL ${fmtPct(snap.pnlPct ?? snap.priceDeltaPct)})`,
        `  ${fmtAmount(snap.totalXHuman, snap.position.baseToken.symbol)} / ${fmtAmount(snap.totalYHuman, snap.position.quoteToken.symbol)}`,
      );
    }
  }

  return lines.join("\n");
}

export async function setupTelegram(app: App): Promise<Bot<BotContext>> {
  const bot = new Bot<BotContext>(app.env.telegramBotToken);

  bot.use(session({ initial: () => ({}) }));
  bot.use(conversations());
  bot.use(auth(app));

  // ── Conversations ──────────────────────────────────────
  async function createWalletFlow(conversation: Conversation<BotContext>, ctx: BotContext) {
    await ctx.reply("Name for the new wallet:", {
      reply_markup: new InlineKeyboard().text("Cancel", "cancel"),
    });
    const name = await askText(conversation);
    const wallet = app.wallets.create(name);
    app.addActivity({ level: "success", category: "wallet", message: `Wallet add · ${wallet.name}` });
    await ctx.reply(`Wallet created\n\n<b>${wallet.name}</b>\n<code>${wallet.address}</code>`, {
      parse_mode: "HTML",
      reply_markup: walletKeyboard(wallet),
    });
  }

  async function importWalletFlow(conversation: Conversation<BotContext>, ctx: BotContext) {
    await ctx.reply("Name for the imported wallet:");
    const name = await askText(conversation);
    await ctx.reply(
      "Send the <b>private key</b> (base58) or <b>seed phrase</b> (12/24 words).\n\n" +
        "It is encrypted at rest. Never share it publicly.",
      { parse_mode: "HTML" },
    );
    const secret = await askText(conversation);
    try {
      const wallet = app.wallets.import(name, secret);
      app.addActivity({ level: "success", category: "wallet", message: `Wallet import · ${wallet.name}` });
      await ctx.reply(`Wallet imported\n\n<b>${wallet.name}</b>\n<code>${wallet.address}</code>`, {
        parse_mode: "HTML",
        reply_markup: walletKeyboard(wallet),
      });
    } catch (err) {
      await ctx.reply(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function renameWalletFlow(conversation: Conversation<BotContext>, ctx: BotContext) {
    const walletId = pendingRename.get(ctx.chat?.id ?? 0);
    pendingRename.delete(ctx.chat?.id ?? 0);
    if (!walletId) {
      await ctx.reply("Rename cancelled.");
      return;
    }
    await ctx.reply("New name:");
    const name = await askText(conversation);
    const wallet = app.wallets.rename(walletId, name);
    if (wallet) await ctx.reply(`Renamed to <b>${wallet.name}</b>`, { parse_mode: "HTML", reply_markup: walletKeyboard(wallet) });
  }

  async function openPositionFlow(conversation: Conversation<BotContext>, ctx: BotContext) {
    const wallets = app.wallets.list();
    if (wallets.length === 0) {
      await ctx.reply("No wallets yet. Create one first.");
      return;
    }

    let wallet: Wallet;
    if (wallets.length === 1) {
      wallet = wallets[0];
    } else {
      const kb = new InlineKeyboard();
      wallets.forEach((w, i) => kb.text(`${i + 1}. ${w.name}`, `open:wallet:${w.id}`).row());
      kb.text("Cancel", "cancel");
      await ctx.reply("Select wallet:", { reply_markup: kb });
      const response = await conversation.waitForCallbackQuery(/^(?:open:wallet:|cancel$)/);
      await response.answerCallbackQuery();
      if (response.callbackQuery.data === "cancel") {
        await ctx.reply("Cancelled.");
        return;
      }
      wallet = app.wallets.get(response.callbackQuery.data.split(":")[2])!;
    }

    const balance = await walletSol(app, wallet.address);
    await ctx.reply(
      `Wallet <b>${wallet.name}</b> · balance <b>${fmtCompact(balance)} SOL</b>\n\n` +
        `Paste a <b>token address</b> to find SOL pools, a <b>pool address</b>, or send <code>-</code> for the default pool.`,
      { parse_mode: "HTML", reply_markup: new InlineKeyboard().text("Cancel", "cancel") },
    );
    const input = await askText(conversation);

    let poolAddress: string;
    let poolLabel: string;
    let poolDetail = "";

    if (input === "-") {
      const fallback = app.config.defaultPoolAddress;
      if (!fallback) {
        await ctx.reply("No default pool configured.");
        return;
      }
      poolAddress = fallback;
      poolLabel = short(fallback, 6, 6);
    } else {
      await ctx.reply("Searching pools…");
      let chosen: DiscoveredPool | undefined;
      try {
        const discovery = await discoverPoolsByToken(input, { limit: 5 });
        if (discovery.pools.length > 0) {
          const kb = new InlineKeyboard();
          discovery.pools.forEach((p) => {
            const star = p.recommended ? "⭐ " : "";
            kb.text(`${star}${p.name} · ${p.baseFeePct}% · ${fmtUsd(p.tvl)}`, `poolsel:${p.address}`).row();
          });
          kb.text("Cancel", "cancel").row();
          await ctx.reply(poolListMessage(discovery), { parse_mode: "HTML", reply_markup: kb });
          const sel = await conversation.waitForCallbackQuery(/^(?:poolsel:|cancel$)/);
          await sel.answerCallbackQuery();
          if (sel.callbackQuery.data === "cancel") {
            await ctx.reply("Cancelled.");
            return;
          }
          const address = sel.callbackQuery.data.slice("poolsel:".length);
          chosen = discovery.pools.find((p) => p.address === address);
        }
      } catch (err) {
        await ctx.reply(`Pool search failed: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }

      if (chosen) {
        poolAddress = chosen.address;
        poolLabel = chosen.name;
        poolDetail =
          `Fee tier <code>${chosen.baseFeePct}%</code> · bin <code>${chosen.binStep}</code>\n` +
          `TVL <code>${fmtUsd(chosen.tvl)}</code> · Vol24h <code>${fmtUsd(chosen.volume24h)}</code> · Fees <code>${fmtUsd(chosen.totalFees)}</code>`;
      } else {
        // Not a token with SOL pools — maybe a raw pool address.
        try {
          const meta = await app.dlmm.getPoolMeta(input);
          poolAddress = input;
          poolLabel = `${meta.baseToken.symbol}-${meta.quoteToken.symbol}`;
        } catch {
          await ctx.reply("No SOL pools found for that token, and it is not a valid pool.");
          return;
        }
      }
    }

    await ctx.reply(`Amount of SOL to deposit (balance ${fmtCompact(balance)} SOL):`);
    const amountText = await askText(conversation);
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      await ctx.reply("Invalid amount.");
      return;
    }

    await ctx.reply(
      `<b>Confirm open?</b>\n\n` +
        `Wallet: <b>${wallet.name}</b> · ${fmtCompact(balance)} SOL\n` +
        `Pool: <b>${poolLabel}</b> <code>${short(poolAddress, 6, 6)}</code>\n` +
        (poolDetail ? `${poolDetail}\n` : "") +
        `Amount: <b>${fmtCompact(amount)} SOL</b>\n` +
        `Mode: <code>${app.config.dryRun ? "dry-run" : "live"}</code>`,
      {
        parse_mode: "HTML",
        reply_markup: new InlineKeyboard().text("Confirm", "open:confirm").text("Cancel", "cancel"),
      },
    );
    const confirm = await conversation.waitForCallbackQuery(/^open:(confirm|cancel)$/);
    await confirm.answerCallbackQuery();
    if (confirm.callbackQuery.data === "open:cancel") {
      await ctx.reply("Cancelled.");
      return;
    }

    try {
      const result = await openPosition(app, { walletId: wallet.id, poolAddress, amountHuman: amount });
      await ctx.reply(
        `<b>Position opened</b>\n\n` +
          `<b>${result.position.name}</b>\n` +
          `Pool: <code>${result.position.poolAddress}</code>\n` +
          `Entry: <code>${fmtNum(result.position.entryPrice, 4)}</code>\n` +
          `Tx: <code>${fmtSignatures(result.signatures, result.dryRun)}</code>`,
        { parse_mode: "HTML", reply_markup: positionKeyboard(result.position) },
      );
    } catch (err) {
      await ctx.reply(`Open failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function editConfigFlow(conversation: Conversation<BotContext>, ctx: BotContext) {
    const fields: { key: keyof BotConfig; label: string; numeric: boolean }[] = [
      { key: "defaultPoolAddress", label: "Default pool address", numeric: false },
      { key: "defaultBinRange", label: "Bin range (position width)", numeric: true },
      { key: "defaultFlipBins", label: "Flip trigger (bins)", numeric: true },
      { key: "defaultTakeProfitPct", label: "Take profit (%)", numeric: true },
      { key: "defaultStopLossPct", label: "Stop loss (%)", numeric: true },
      { key: "monitorIntervalMs", label: "Monitor interval (ms)", numeric: true },
      { key: "flipCooldownMs", label: "Flip cooldown (ms)", numeric: true },
    ];

    for (const field of fields) {
      const current = app.config[field.key];
      await ctx.reply(`${field.label}\ncurrent: <code>${String(current)}</code>\nsend new value or <code>-</code> to skip:`, {
        parse_mode: "HTML",
      });
      const answer = await askText(conversation);
      if (answer === "-") continue;

      const value = field.numeric ? Number(answer) : answer;
      if (field.numeric && !Number.isFinite(value as number)) continue;

      app.state.updateConfig({ [field.key]: value } as never);
    }

    await ctx.reply("Config updated.", { reply_markup: settingsKeyboard(app) });
  }

  bot.use(createConversation(createWalletFlow, "createWalletFlow"));
  bot.use(createConversation(importWalletFlow, "importWalletFlow"));
  bot.use(createConversation(renameWalletFlow, "renameWalletFlow"));
  bot.use(createConversation(openPositionFlow, "openPositionFlow"));
  bot.use(createConversation(editConfigFlow, "editConfigFlow"));

  // ── Commands ───────────────────────────────────────────
  bot.command("start", async (ctx) => {
    await ctx.reply("<b>Auto Reshape DLMM</b> — Bid-Ask Flip bot\n\nUse the menu below or /help.", {
      parse_mode: "HTML",
      reply_markup: menuKeyboard(),
    });
  });
  bot.command("menu", async (ctx) => ctx.reply("Main menu", { reply_markup: menuKeyboard() }));
  bot.command("status", async (ctx) => ctx.reply(await statusMessage(app), { parse_mode: "HTML" }));
  bot.command("wallets", async (ctx) => {
    const wallets = app.wallets.list();
    if (wallets.length === 0) {
      await ctx.reply("No wallets yet.", {
        reply_markup: new InlineKeyboard().text("Create", "wallet:create").text("Import", "wallet:import"),
      });
      return;
    }
    const kb = new InlineKeyboard();
    wallets.forEach((w) => kb.text(w.name, `wallet:${w.id}:menu`).row());
    kb.text("Create", "wallet:create").text("Import", "wallet:import").row().text("Back", "menu");
    await ctx.reply("Wallets", { reply_markup: kb });
  });
  bot.command("positions", async (ctx) => {
    const positions = app.state.listPositions().filter((p) => p.status !== "closed");
    if (positions.length === 0) {
      await ctx.reply("No positions yet.", { reply_markup: new InlineKeyboard().text("Open", "open:start") });
      return;
    }
    const kb = new InlineKeyboard();
    positions.forEach((p) => kb.text(p.name, `pos:${p.id}:menu`).row());
    kb.text("Back", "menu");
    await ctx.reply("Positions", { reply_markup: kb });
  });
  bot.command("open", async (ctx) => ctx.conversation.enter("openPositionFlow"));
  bot.command("config", async (ctx) => ctx.reply("Settings", { reply_markup: settingsKeyboard(app) }));
  bot.command("stop", async (ctx) => {
    const next = app.state.updateConfig({ emergencyStop: !app.config.emergencyStop });
    app.addActivity({ level: "warn", category: "system", message: `Emergency stop ${next.emergencyStop ? "on" : "off"}` });
    await ctx.reply(`Emergency stop: <code>${next.emergencyStop ? "ON" : "OFF"}</code>`, {
      parse_mode: "HTML",
      reply_markup: settingsKeyboard(app),
    });
  });
  bot.command("help", async (ctx) => {
    await ctx.reply(
      "<b>Commands</b>\n" +
        "/menu — main menu\n/status — overview\n/wallets — manage wallets\n/positions — manage positions\n" +
        "/open — open a position\n/config — settings\n/stop — emergency stop toggle",
      { parse_mode: "HTML", reply_markup: menuKeyboard() },
    );
  });

  // ── Callback routing ───────────────────────────────────
  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    await ctx.answerCallbackQuery();

    if (data === "cancel") {
      await ctx.editMessageText("Cancelled.");
      return;
    }
    if (data === "menu") {
      await ctx.editMessageText("Main menu", { reply_markup: menuKeyboard() });
      return;
    }
    if (data === "status") {
      await ctx.editMessageText(await statusMessage(app), { parse_mode: "HTML", reply_markup: menuKeyboard() });
      return;
    }
    if (data === "wallets") {
      const wallets = app.wallets.list();
      const kb = new InlineKeyboard();
      wallets.forEach((w) => kb.text(w.name, `wallet:${w.id}:menu`).row());
      kb.text("Create", "wallet:create").text("Import", "wallet:import").row().text("Back", "menu");
      await ctx.editMessageText("Wallets", { reply_markup: kb });
      return;
    }
    if (data === "positions") {
      const positions = app.state.listPositions().filter((p) => p.status !== "closed");
      const kb = new InlineKeyboard();
      positions.forEach((p) => kb.text(p.name, `pos:${p.id}:menu`).row());
      kb.text("Back", "menu");
      await ctx.editMessageText("Positions", { reply_markup: kb });
      return;
    }
    if (data === "settings") {
      await ctx.editMessageText("Settings", { reply_markup: settingsKeyboard(app) });
      return;
    }
    if (data === "stop:toggle") {
      const next = app.state.updateConfig({ emergencyStop: !app.config.emergencyStop });
      app.addActivity({ level: "warn", category: "system", message: `Emergency stop ${next.emergencyStop ? "on" : "off"}` });
      await ctx.editMessageText(`Emergency stop: <code>${next.emergencyStop ? "ON" : "OFF"}</code>`, {
        parse_mode: "HTML",
        reply_markup: settingsKeyboard(app),
      });
      return;
    }
    if (data === "config:dryn:toggle") {
      const next = app.state.updateConfig({ dryRun: !app.config.dryRun });
      app.addActivity({ level: "info", category: "config", message: `Mode · ${next.dryRun ? "DRY-RUN" : "LIVE"}` });
      await ctx.editMessageText("Settings", { reply_markup: settingsKeyboard(app) });
      return;
    }
    if (data === "config:edit") {
      await ctx.conversation.enter("editConfigFlow");
      return;
    }
    if (data === "wallet:create") {
      await ctx.conversation.enter("createWalletFlow");
      return;
    }
    if (data === "wallet:import") {
      await ctx.conversation.enter("importWalletFlow");
      return;
    }
    if (data === "open:start") {
      await ctx.conversation.enter("openPositionFlow");
      return;
    }

    const walletMatch = data.match(/^wallet:([^:]+):(.+)$/);
    if (walletMatch) {
      const [, walletId, action] = walletMatch;
      const wallet = app.wallets.get(walletId);
      if (!wallet) return;

      if (action === "menu") {
        const bal = await walletSol(app, wallet.address);
        await ctx.editMessageText(
          `<b>${wallet.name}</b>\n<code>${wallet.address}</code>\nBalance: <b>${fmtCompact(bal)} SOL</b>`,
          { parse_mode: "HTML", reply_markup: walletKeyboard(wallet) },
        );
        return;
      }
      if (action === "rename") {
        pendingRename.set(ctx.chat?.id ?? 0, walletId);
        await ctx.conversation.enter("renameWalletFlow");
        return;
      }
      if (action === "export") {
        await ctx.editMessageText(
          `<b>Export private key?</b>\n\nThis reveals the secret key. Anyone with it controls the wallet.\n\n<b>${wallet.name}</b> <code>${wallet.address}</code>`,
          {
            parse_mode: "HTML",
            reply_markup: new InlineKeyboard()
              .text("Reveal once", `wallet:${wallet.id}:export:confirm`)
              .text("Cancel", `wallet:${wallet.id}:menu`),
          },
        );
        return;
      }
      if (action === "export:confirm") {
        const secret = app.wallets.exportBase58(walletId);
        app.addActivity({ level: "warn", category: "wallet", message: `Wallet export · ${wallet.name}` });
        await ctx.editMessageText(
          `<b>Private key</b> (base58)\n\n<code>${secret}</code>\n\nDelete this message after use.`,
          { parse_mode: "HTML" },
        );
        return;
      }
      if (action === "delete") {
        await ctx.editMessageText(
          `<b>Delete wallet?</b>\n\nThis is irreversible. Encrypted key will be removed.\n\n<b>${wallet.name}</b> <code>${wallet.address}</code>`,
          {
            parse_mode: "HTML",
            reply_markup: new InlineKeyboard()
              .text("Yes, delete", `wallet:${wallet.id}:delete:confirm`)
              .text("Cancel", `wallet:${wallet.id}:menu`),
          },
        );
        return;
      }
      if (action === "delete:confirm") {
        app.wallets.delete(walletId);
        app.addActivity({ level: "warn", category: "wallet", message: `Wallet delete · ${wallet.name}` });
        await ctx.editMessageText("Wallet deleted.");
        return;
      }
      return;
    }

    const posMatch = data.match(/^pos:([^:]+):(.+)$/);
    if (posMatch) {
      const [, positionId, action] = posMatch;
      const position = app.state.getPosition(positionId);
      if (!position) return;

      if (action === "menu") {
        await ctx.editMessageText(positionInfoText(position), {
          parse_mode: "HTML",
          reply_markup: positionKeyboard(position),
        });
        return;
      }
      if (action === "autoflip") {
        const next = setPositionAutoFlip(app, positionId, !isAutoFlipEnabled(position));
        await ctx.editMessageText(positionInfoText(next), {
          parse_mode: "HTML",
          reply_markup: positionKeyboard(next),
        });
        return;
      }
      if (action === "tp" || action === "sl") {
        const current =
          action === "tp"
            ? position.takeProfitEnabled === true
            : position.stopLossEnabled === true;
        const next = setPositionRisk(
          app,
          positionId,
          action === "tp" ? { takeProfitEnabled: !current } : { stopLossEnabled: !current },
        );
        await ctx.editMessageText(positionInfoText(next), {
          parse_mode: "HTML",
          reply_markup: positionKeyboard(next),
        });
        return;
      }
      if (action === "flip") {
        await ctx.editMessageText(
          `<b>Flip ${position.name}?</b>\n\nWithdraws token side, re-adds into same position.`,
          {
            parse_mode: "HTML",
            reply_markup: new InlineKeyboard()
              .text("Confirm flip", `pos:${position.id}:flip:confirm`)
              .text("Cancel", `pos:${position.id}:menu`),
          },
        );
        return;
      }
      if (action === "flip:confirm") {
        try {
          const result = await flipPosition(app, positionId);
          const token = position.baseToken.mint === NATIVE_SOL_MINT ? position.quoteToken : position.baseToken;
          await ctx.editMessageText(
            result.flipped
              ? `<b>Flip done</b>\nWithdrew <code>${fmtAmount(Number(result.withdrawnY) / 10 ** token.decimals, token.symbol)}</code>\nRe-added <code>${fmtAmount(Number(result.reAddY) / 10 ** token.decimals, token.symbol)}</code>\nTx: <code>${fmtSignatures(result.signatures, result.dryRun)}</code>`
              : `Flip skipped: <code>${result.reason}</code>`,
            { parse_mode: "HTML", reply_markup: positionKeyboard(position) },
          );
        } catch (err) {
          await ctx.editMessageText(`Flip failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }
      if (action === "close") {
        await ctx.editMessageText(
          `<b>Close ${position.name}?</b>\n\nFull withdraw + claim fees + close position.`,
          {
            parse_mode: "HTML",
            reply_markup: new InlineKeyboard()
              .text("Yes, close", `pos:${position.id}:close:confirm`)
              .text("Cancel", `pos:${position.id}:menu`),
          },
        );
        return;
      }
      if (action === "close:confirm") {
        try {
          const result = await closePosition(app, positionId);
          await ctx.editMessageText(
            `<b>Position closed</b>\nTx: <code>${fmtSignatures(result.signatures, result.dryRun)}</code>`,
            { parse_mode: "HTML", reply_markup: menuKeyboard() },
          );
        } catch (err) {
          await ctx.editMessageText(`Close failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }
      if (action === "pause" || action === "resume") {
        setPositionPaused(app, positionId, action === "pause");
        await ctx.editMessageText(
          `<b>${position.name}</b> — ${action === "pause" ? "paused" : "resumed"}`,
          { parse_mode: "HTML", reply_markup: positionKeyboard(app.state.getPosition(positionId)!) },
        );
        return;
      }
      return;
    }

    return;
  });

  // Command registration is cosmetic; a Telegram network hiccup must not kill
  // the bot process (and therefore the dashboard) at startup.
  void bot.api
    .setMyCommands([
      { command: "start", description: "Welcome + main menu" },
      { command: "menu", description: "Open main menu" },
      { command: "status", description: "Overview status" },
      { command: "wallets", description: "Manage wallets" },
      { command: "positions", description: "Manage positions" },
      { command: "open", description: "Open a Bid-Ask position" },
      { command: "config", description: "Bot settings" },
      { command: "stop", description: "Toggle emergency stop" },
      { command: "help", description: "Show help" },
    ])
    .catch((err) => {
      app.logger.warn("Telegram command menu not set", {
        error: err instanceof Error ? err.message : String(err),
      });
    });

  void bot
    .start({
      onStart: (info) => app.logger.info("Telegram bot started", { username: info.username }),
    })
    .catch((err) => {
      app.logger.error("Telegram bot stopped", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  return bot;
}
