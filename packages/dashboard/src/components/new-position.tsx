"use client";

import { useEffect, useMemo, useState } from "react";
import type { Overview } from "@autoreshape/core";
import { api } from "../lib/api";
import { refresh } from "../lib/dashboard-store";
import { compact, num, usd } from "../lib/format";
import {
  HIGH_BIN_STEP,
  LOW_TVL_USD,
  discoverPoolsForNewPosition,
  type PoolRow,
} from "../lib/meteora-pools";
import { buildPreviewQuote, type PreviewQuote } from "../lib/dlmm-preview";
import { AlertTriangle, ArrowLeftRight, Check, Star } from "./icons";
import { Overlay, SheetHeader } from "./overlay";
import { Button, cx, inputClass } from "./ui";

const MAX_BINS = 70;
const MAX_POOL_RESULTS = 12;
const SOL_BUFFER = 0.005;
const FALLBACK_RENT = 0.05740608 + 0.07143744;

type Step = 1 | 2 | 3;
type SortKey = "fee" | "tvl" | "volume";

function sol6(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 6, minimumFractionDigits: 0 })} SOL`;
}

function pairName(pool: PoolRow): string {
  return `${pool.baseToken.symbol}-${pool.quoteToken.symbol}`;
}

function feeTvlPct(pool: PoolRow): string {
  return `${(pool.feeTvlRatio24h * 100).toFixed(2)}%`;
}

function isLowTvl(pool: PoolRow): boolean {
  return pool.tvl > 0 && pool.tvl < LOW_TVL_USD;
}

function isHighBinStep(pool: PoolRow): boolean {
  return pool.binStep > HIGH_BIN_STEP;
}

function RangeChart({ quote }: { quote: PreviewQuote }) {
  const r = quote.range;
  const width = Math.max(1, r.width);
  const flipPct =
    r.maxBinId === r.minBinId
      ? 0
      : ((r.flipBinId - r.minBinId) / (r.maxBinId - r.minBinId)) * 100;
  const showFlip = r.flipBinId >= r.minBinId && r.flipBinId <= r.maxBinId;
  const currentPct = r.solIsBase ? 0 : 100;

  return (
    <div>
      <div className="relative h-16 border-b border-line bg-panel2/50">
        <div
          className="absolute inset-0 grid items-end gap-px"
          style={{ gridTemplateColumns: `repeat(${width}, minmax(0,1fr))` }}
          role="img"
          aria-label="Estimated position range"
        >
          {Array.from({ length: width }).map((_, i) => (
            <div key={i} className="h-3/4 w-full bg-chart" />
          ))}
        </div>
        {showFlip ? (
          <div
            className="absolute inset-y-0 border-l border-dashed border-chart/70"
            style={{ left: `${flipPct}%` }}
            aria-hidden="true"
          />
        ) : null}
        <div
          className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-chart"
          style={{ left: `${currentPct}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-dim">
        <span title="Lower price">{num(r.lowerPrice)}</span>
        <span className="text-faint">flip -{r.flipBins} bins</span>
        <span title="Upper price">{num(r.upperPrice)}</span>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[10px] text-dim">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 bg-chart" aria-hidden="true" />
          SOL
        </span>
        <span className="text-faint">
          {r.solIsBase ? "quote side" : "bid side"} · estimated
        </span>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="animate-pulse border border-line px-3 py-2">
          <div className="h-2 w-24 bg-line" />
          <div className="mt-2 h-2 w-full bg-line/70" />
        </div>
      ))}
    </div>
  );
}

function WarningIcon({ label }: { label: string }) {
  return (
    <span title={label} aria-label={label} className="inline-flex shrink-0 text-dim">
      <AlertTriangle size={12} />
    </span>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2">
      <span className="shrink-0 text-[10px] text-dim">{label}</span>
      <span className="truncate text-[11px] text-muted">{value}</span>
    </div>
  );
}

export function NewPositionSheet({
  open,
  onClose,
  onOpened,
  overview,
}: {
  open: boolean;
  onClose: () => void;
  onOpened?: (positionId: string) => void;
  overview: Overview | null;
}) {
  const wallets = overview?.wallets ?? [];
  const balances = overview?.walletBalances ?? [];
  const config = overview?.config;
  const defaultPool = config?.defaultPoolAddress ?? "";
  const width = Math.max(1, Math.min(Math.round(config?.defaultBinRange ?? MAX_BINS), MAX_BINS));
  const flipBins = Math.max(1, Math.round(config?.defaultFlipBins ?? 14));
  const priorityFee = config?.priorityFeeMicroLamports ?? 0;
  const prioritySol = (priorityFee * 200_000) / 1_000_000 / 1_000_000_000;
  const fallbackOverhead = FALLBACK_RENT + 0.000005 + prioritySol;

  const [step, setStep] = useState<Step>(1);
  const [token, setToken] = useState("");
  const [pools, setPools] = useState<PoolRow[] | null>(null);
  const [limited, setLimited] = useState(false);
  const [finding, setFinding] = useState(false);
  const [poolError, setPoolError] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [sort, setSort] = useState<SortKey>("fee");
  const [walletId, setWalletId] = useState("");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<PreviewQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wallets.length === 1) setWalletId(wallets[0].id);
  }, [wallets]);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setToken("");
      setPools(null);
      setLimited(false);
      setFinding(false);
      setPoolError(null);
      setSelected("");
      setAmount("");
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      setOpening(false);
      setError(null);
    }
  }, [open]);

  const selectedPool = useMemo(
    () => pools?.find((p) => p.address === selected) ?? null,
    [pools, selected],
  );

  const sortedPools = useMemo(() => {
    if (!pools) return [];
    const copy = [...pools];
    copy.sort((a, b) => {
      if (sort === "tvl") return b.tvl - a.tvl;
      if (sort === "volume") return b.volume24h - a.volume24h;
      return b.feeTvlRatio24h - a.feeTvlRatio24h;
    });
    return copy.slice(0, MAX_POOL_RESULTS);
  }, [pools, sort]);

  useEffect(() => {
    if (!open || step !== 3 || !selectedPool || !config) return;
    let cancelled = false;
    setQuoteLoading(true);
    setQuote(null);
    setQuoteError(null);
    buildPreviewQuote({
      rpcUrl: config.rpcUrl,
      pool: selectedPool,
      binRange: width,
      flipBins,
      priorityFeeMicroLamports: priorityFee,
    })
      .then((next) => {
        if (!cancelled) setQuote(next);
      })
      .catch((err) => {
        if (!cancelled) setQuoteError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, step, selectedPool?.address, config?.rpcUrl, width, flipBins, priorityFee]);

  const balance = balances.find((b) => b.walletId === walletId)?.sol ?? 0;
  const amountNum = Number(amount);
  const validAmount = Number.isFinite(amountNum) && amountNum > 0;
  const overhead = quote?.totalOverheadSol ?? fallbackOverhead;
  const maxAmount = Math.max(0, Math.floor((balance - overhead - SOL_BUFFER) * 10_000) / 10_000);
  const totalNeeded = validAmount ? amountNum + overhead : 0;
  const insufficient = validAmount && totalNeeded > balance;
  const remaining = balance - totalNeeded;

  async function findPools() {
    if (!token.trim() || finding) return;
    setFinding(true);
    setPoolError(null);
    setPools(null);
    setSelected("");
    setStep(2);
    try {
      const result = await discoverPoolsForNewPosition(token.trim(), defaultPool);
      setPools(result.pools);
      setLimited(result.limited);
      const preferred = result.pools.find((p) => p.address === defaultPool);
      if (preferred) setSelected(preferred.address);
    } catch (err) {
      setPoolError(err instanceof Error ? err.message : String(err));
    } finally {
      setFinding(false);
    }
  }

  function setMax() {
    setAmount(maxAmount > 0 ? String(maxAmount) : "0");
  }

  async function submit() {
    if (!walletId || !selectedPool || !validAmount || !quote || insufficient) return;
    setOpening(true);
    setError(null);
    try {
      const result = await api.openPosition({
        walletId,
        amount: amountNum,
        poolAddress: selectedPool.address,
      });
      await refresh();
      onOpened?.(result.position.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpening(false);
    }
  }

  const activeStep = (n: Step) => (step === n ? "text-fg" : "text-dim");
  const canOpen = Boolean(quote && !quoteLoading && validAmount && !insufficient && walletId);

  return (
    <Overlay open={open} onClose={onClose} label="New position">
      <SheetHeader title="New position" onClose={onClose} />

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.14em]">
          <span className={activeStep(1)}>1 Token</span>
          <span className={activeStep(2)}>2 Pool</span>
          <span className={activeStep(3)}>3 Review</span>
        </div>

        {error ? (
          <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{error}</div>
        ) : null}

        {step === 1 ? (
          <section className="space-y-2">
            <div className="text-[10px] uppercase tracking-[0.14em] text-dim">Token mint</div>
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
            <div className="text-[10px] text-faint">
              Only pools with a SOL side are shown. Default sort: fee/TVL.
            </div>
            {poolError ? <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{poolError}</div> : null}
          </section>
        ) : null}

        {step === 2 ? (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] uppercase tracking-[0.14em] text-dim">Select pool</div>
              {limited ? <span className="text-[10px] text-faint">limited results</span> : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["fee", "tvl", "volume"] as SortKey[]).map((key) => (
                <Button key={key} size="sm" active={sort === key} onClick={() => setSort(key)}>
                  {key === "fee" ? "Fee/TVL" : key}
                </Button>
              ))}
            </div>

            {finding ? (
              <SkeletonRows />
            ) : !pools ? (
              <div className="text-[11px] text-dim">Search for a token first.</div>
            ) : sortedPools.length === 0 ? (
              <div className="text-[11px] text-dim">No SOL pools found.</div>
            ) : (
              <div className="space-y-1.5">
                {sortedPools.map((pool) => {
                  const active = selected === pool.address;
                  const low = isLowTvl(pool);
                  const high = isHighBinStep(pool);
                  return (
                    <button
                      key={pool.address}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelected(pool.address);
                        setStep(3);
                      }}
                      className={cx(
                        "block min-h-11 w-full border px-3 py-2 text-left",
                        active
                          ? "border-accent bg-panel2 text-fg"
                          : "border-line text-muted hover:border-line2 hover:text-fg",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {active ? <Check size={12} /> : null}
                          <span className="truncate text-[12px] font-bold text-fg">{pairName(pool)}</span>
                          {pool.recommended ? (
                            <Star size={12} title="Recommended pool" className="shrink-0 text-fg" />
                          ) : null}
                          {low ? <WarningIcon label={`Low TVL (< $${LOW_TVL_USD.toLocaleString()})`} /> : null}
                          {high ? <WarningIcon label={`High bin step (> ${HIGH_BIN_STEP})`} /> : null}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">{feeTvlPct(pool)}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                        <Metric label="TVL" value={usd(pool.tvl)} />
                        <Metric label="24h vol" value={usd(pool.volume24h)} />
                        <Metric label="24h fees" value={usd(pool.fees24h)} />
                        <Metric
                          label="Bin"
                          value={`b${pool.binStep} · ${pool.baseFeePct}%`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            {poolError ? <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{poolError}</div> : null}
          </section>
        ) : null}

        {step === 3 ? (
          <section className="space-y-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-dim">Wallet &amp; amount</div>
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
                    {w.name} ({w.address.slice(0, 4)}…{w.address.slice(-4)})
                  </option>
                ))}
              </select>
            ) : wallets.length === 1 ? (
              <div className="text-[11px] text-muted">
                {wallets[0].name} · {wallets[0].address.slice(0, 4)}…{wallets[0].address.slice(-4)}
              </div>
            ) : (
              <div className="text-[11px] text-dim">No wallets. Add one in Wallets.</div>
            )}

            <div className="flex gap-2">
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                placeholder="SOL amount"
                aria-label="SOL amount"
                className={inputClass}
              />
              <Button onClick={setMax} disabled={maxAmount <= 0}>
                Max
              </Button>
            </div>
            <div className="flex justify-between text-[10px] text-faint">
              <span>balance {compact(balance)} SOL</span>
              <span>max {compact(maxAmount)} SOL</span>
            </div>

            <div className="space-y-1 border border-line px-3 py-2 text-[10px] text-dim">
              <div className="flex justify-between gap-2">
                <span>Bin range</span>
                <span className="text-muted">{width} bins</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Flip trigger</span>
                <span className="text-muted">{flipBins} bins</span>
              </div>
              <div className="text-faint">Range and flip trigger come from Settings.</div>
            </div>

          </section>
        ) : null}

        {step === 3 && selectedPool ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] uppercase tracking-[0.14em] text-dim">Preview</div>
              <span className="text-[10px] text-faint">{pairName(selectedPool)}</span>
            </div>

            {quoteLoading ? (
              <SkeletonRows />
            ) : quoteError ? (
              <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{quoteError}</div>
            ) : quote ? (
              <>
                <RangeChart quote={quote} />

                <div className="space-y-1 border border-line px-3 py-2 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">Position rent (refundable, est.)</span>
                    <span className="text-muted">{sol6(quote.positionRentSol + quote.bitmapRentSol)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">
                      Bin arrays ({quote.binArraysCount}) (refundable, est.)
                    </span>
                    <span className="text-muted">{sol6(quote.binArrayRentSol)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">Transaction fee (est.)</span>
                    <span className="text-muted">{sol6(quote.transactionFeeSol)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">Priority fee (est.)</span>
                    <span className="text-muted">{sol6(quote.priorityFeeSol)}</span>
                  </div>
                  <div className="mt-1 flex justify-between gap-2 border-t border-line pt-1">
                    <span className="text-fg">Total SOL needed (est.)</span>
                    <span className="text-fg">{sol6(totalNeeded)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">Wallet balance</span>
                    <span className="text-muted">{sol6(balance)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-dim">Remaining after opening</span>
                    <span className={cx("text-muted", remaining < 0 && "text-fg")}>{sol6(remaining)}</span>
                  </div>
                  <div className="pt-1 text-[10px] text-faint">
                    {quote.estimated ? "Conservative estimate (SDK quote unavailable)." : "All costs are estimates."}
                  </div>
                </div>

                {isLowTvl(selectedPool) ? (
                  <div className="flex items-start gap-1.5 text-[10px] text-muted">
                    <AlertTriangle size={12} />
                    <span>Low pool TVL (&lt; ${LOW_TVL_USD.toLocaleString()}).</span>
                  </div>
                ) : null}
                {isHighBinStep(selectedPool) ? (
                  <div className="flex items-start gap-1.5 text-[10px] text-muted">
                    <AlertTriangle size={12} />
                    <span>High bin step (&gt; {HIGH_BIN_STEP}).</span>
                  </div>
                ) : null}
                {insufficient ? (
                  <div className="flex items-start gap-1.5 text-[10px] text-muted">
                    <AlertTriangle size={12} />
                    <span>Insufficient balance for amount + estimated costs.</span>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}

      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-panel p-3">
        {step > 1 ? (
          <Button onClick={() => setStep((s) => (s - 1) as Step)} disabled={opening}>
            Back
          </Button>
        ) : (
          <Button onClick={onClose}>Cancel</Button>
        )}
        <span className="flex-1" />
        {step === 3 ? (
          <Button
            variant="primary"
            disabled={!canOpen || opening}
            onClick={submit}
            className="gap-1.5"
          >
            <ArrowLeftRight size={14} />
            {opening ? "Opening" : "Open position"}
          </Button>
        ) : null}
      </div>
    </Overlay>
  );
}
