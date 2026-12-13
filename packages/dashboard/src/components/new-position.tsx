"use client";

import { useEffect, useState } from "react";
import type { Overview, PoolDiscovery } from "@autoreshape/core";
import { api } from "../lib/api";
import { refresh } from "../lib/dashboard-store";
import { compact, short, usd } from "../lib/format";
import { ArrowLeftRight, Check } from "./icons";
import { Overlay, SheetHeader } from "./overlay";
import { Button, cx, inputClass } from "./ui";

export function NewPositionSheet({
  open,
  onClose,
  overview,
}: {
  open: boolean;
  onClose: () => void;
  overview: Overview | null;
}) {
  const wallets = overview?.wallets ?? [];
  const balances = overview?.walletBalances ?? [];
  const defaultPool = overview?.config.defaultPoolAddress ?? "";

  const [token, setToken] = useState("");
  const [discovery, setDiscovery] = useState<PoolDiscovery | null>(null);
  const [finding, setFinding] = useState(false);
  const [selectedPool, setSelectedPool] = useState("");
  const [walletId, setWalletId] = useState("");
  const [amount, setAmount] = useState("");
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wallets.length === 1) setWalletId(wallets[0].id);
  }, [wallets]);

  useEffect(() => {
    if (!open) {
      setToken("");
      setDiscovery(null);
      setSelectedPool("");
      setAmount("");
      setError(null);
    }
  }, [open]);

  async function findPools() {
    if (!token.trim()) return;
    setFinding(true);
    setError(null);
    try {
      setDiscovery(await api.pools(token.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setFinding(false);
    }
  }

  async function submit() {
    if (!walletId || !amount) return;
    setOpening(true);
    setError(null);
    try {
      await api.openPosition({
        walletId,
        amount: Number(amount),
        poolAddress: selectedPool || undefined,
      });
      await refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpening(false);
    }
  }

  const selectedBalance = balances.find((b) => b.walletId === walletId)?.sol ?? 0;
  const chosen = selectedPool || defaultPool;
  const canOpen = Boolean(walletId && amount && chosen);

  return (
    <Overlay open={open} onClose={onClose} label="New position">
      <SheetHeader title="New position" onClose={onClose} />

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {error ? (
          <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{error}</div>
        ) : null}

        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-[0.14em] text-dim">1 · Token</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token mint"
              aria-label="Token mint address"
              className={inputClass}
            />
            <Button onClick={findPools} disabled={finding || !token.trim()}>
              {finding ? "Searching" : "Find pools"}
            </Button>
          </div>

          <div className="space-y-1">
            {defaultPool ? (
              <button
                type="button"
                onClick={() => setSelectedPool("")}
                className={cx(
                  "flex w-full items-center justify-between gap-2 border px-3 py-2 text-left text-[11px]",
                  selectedPool === "" ? "border-fg bg-panel2 text-fg" : "border-line text-muted hover:text-fg",
                )}
              >
                <span className="flex items-center gap-1.5">
                  {selectedPool === "" ? <Check size={12} /> : null}
                  Default pool
                </span>
                <span className="text-faint">{short(defaultPool, 6, 6)}</span>
              </button>
            ) : null}

            {discovery
              ? discovery.pools.length === 0
                ? <div className="text-[11px] text-dim">No SOL pools found for {discovery.token.symbol}.</div>
                : discovery.pools.map((p) => (
                    <button
                      key={p.address}
                      type="button"
                      onClick={() => setSelectedPool(p.address)}
                      className={cx(
                        "flex w-full items-center justify-between gap-2 border px-3 py-2 text-left text-[11px]",
                        selectedPool === p.address
                          ? "border-fg bg-panel2 text-fg"
                          : "border-line text-muted hover:text-fg",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {selectedPool === p.address ? <Check size={12} /> : null}
                        <span className="truncate">{p.name}</span>
                        <span className="shrink-0 text-faint">{p.baseFeePct}% · b{p.binStep}</span>
                      </span>
                      <span className="shrink-0 text-faint">TVL {usd(p.tvl)}</span>
                    </button>
                  ))
              : null}
          </div>
          {!chosen ? (
            <div className="text-[10px] text-dim">Select a pool or set a default pool in Settings.</div>
          ) : null}
        </section>

        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-[0.14em] text-dim">2 · Wallet &amp; amount</div>
          {wallets.length > 1 ? (
            <select
              aria-label="Wallet"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className={inputClass}
            >
              <option value="">Select wallet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({short(w.address, 4, 4)})
                </option>
              ))}
            </select>
          ) : wallets.length === 1 ? (
            <div className="text-[11px] text-muted">
              {wallets[0].name} · {short(wallets[0].address, 4, 4)}
            </div>
          ) : (
            <div className="text-[11px] text-dim">No wallets. Add one in Wallets.</div>
          )}
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="SOL amount"
            aria-label="SOL amount"
            className={inputClass}
          />
          {walletId ? (
            <div className="text-[10px] text-faint">balance {compact(selectedBalance)} SOL</div>
          ) : null}
        </section>
      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-panel p-3">
        <Button variant="primary" onClick={submit} disabled={!canOpen || opening} className="flex-1 gap-1.5">
          <ArrowLeftRight size={14} />
          {opening ? "Opening" : "Open position"}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Overlay>
  );
}
