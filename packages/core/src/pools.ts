import { NATIVE_SOL_MINT } from "./solana.js";
import type { DiscoveredPool, PoolDiscovery, TokenInfo } from "./types.js";

const DLMM_DATA_API = "https://dlmm.datapi.meteora.ag";
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MIN_TVL = 500;

interface ApiToken {
  address: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  is_verified?: boolean;
  holders?: number;
  price?: number;
  market_cap?: number;
}

interface ApiPool {
  address: string;
  name?: string;
  token_x?: ApiToken;
  token_y?: ApiToken;
  pool_config?: { bin_step?: number; base_fee_pct?: number };
  tvl?: number;
  current_price?: number;
  apr?: number;
  has_farm?: boolean;
  is_blacklisted?: boolean;
  volume?: Record<string, number>;
  fees?: Record<string, number>;
  cumulative_metrics?: { volume?: number; fees?: number };
  fee_tvl_ratio?: Record<string, number>;
}

interface ApiResponse {
  data?: ApiPool[];
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function tokenInfo(t: ApiToken | undefined, fallback: string): TokenInfo {
  const mint = t?.address ?? fallback;
  return {
    mint,
    decimals: t?.decimals ?? 9,
    symbol: (t?.symbol || mint.slice(0, 6)).trim(),
  };
}

function toDiscoveryToken(t: ApiToken): PoolDiscovery["token"] {
  return {
    mint: t.address,
    decimals: t.decimals ?? 9,
    symbol: (t.symbol || t.address.slice(0, 6)).trim(),
    name: (t.name || t.symbol || t.address.slice(0, 6)).trim(),
    price: t.price,
    marketCap: t.market_cap,
    isVerified: t.is_verified,
    holders: t.holders,
  };
}

function mapPool(p: ApiPool): DiscoveredPool {
  return {
    address: p.address,
    name: p.name ?? `${p.token_x?.symbol ?? "?"}-${p.token_y?.symbol ?? "?"}`,
    baseToken: tokenInfo(p.token_x, p.token_x?.address ?? ""),
    quoteToken: tokenInfo(p.token_y, p.token_y?.address ?? ""),
    binStep: num(p.pool_config?.bin_step),
    baseFeePct: num(p.pool_config?.base_fee_pct),
    tvl: num(p.tvl),
    volume24h: num(p.volume?.["24h"]),
    fees24h: num(p.fees?.["24h"]),
    totalFees: num(p.cumulative_metrics?.fees),
    feeTvlRatio24h: num(p.fee_tvl_ratio?.["24h"]),
    currentPrice: num(p.current_price),
    apr: num(p.apr),
    hasFarm: Boolean(p.has_farm),
    recommended: false,
  };
}

/** Heuristic: prefer deep (TVL) + active (volume/fees) pools, cap yield outliers. */
function score(p: DiscoveredPool): number {
  const tvl = Math.log10(1 + p.tvl);
  const fees = Math.log10(1 + p.fees24h);
  const volume = Math.log10(1 + p.volume24h);
  const yieldPct = Math.min(p.feeTvlRatio24h * 100, 25);
  return tvl + fees * 1.2 + volume * 0.5 + yieldPct * 0.4;
}

function pickToken(all: ApiPool[], mint: string, solPools: ApiPool[]): PoolDiscovery["token"] {
  for (const p of all) {
    if (p.token_x?.address === mint) return toDiscoveryToken(p.token_x);
    if (p.token_y?.address === mint) return toDiscoveryToken(p.token_y);
  }
  const first = (solPools[0] ?? all[0]) as ApiPool | undefined;
  if (first) {
    const other =
      first.token_x?.address === NATIVE_SOL_MINT ? first.token_y : first.token_x;
    if (other) return toDiscoveryToken(other);
  }
  return { mint, decimals: 9, symbol: mint.slice(0, 6), name: mint.slice(0, 6) };
}

export interface DiscoverPoolsOptions {
  /** Max pools to return (default 5) */
  limit?: number;
  /** Override fetch (for testing) */
  fetchImpl?: typeof fetch;
}

/**
 * Finds DLMM pools for a token, keeping only pools with a SOL side (since the bot
 * deposits SOL). Ranked best-first; the top pool is flagged as recommended.
 */
export async function discoverPoolsByToken(
  query: string,
  opts: DiscoverPoolsOptions = {},
): Promise<PoolDiscovery> {
  const mint = query.trim();
  if (!mint) throw new Error("Token address is required");

  const url =
    `${DLMM_DATA_API}/pools?query=${encodeURIComponent(mint)}` +
    `&page_size=100&sort_by=tvl:desc`;

  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new Error(
      `Pool search failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!res.ok) throw new Error(`Pool search failed (HTTP ${res.status})`);

  const payload = (await res.json().catch(() => ({}))) as ApiResponse;
  const all = Array.isArray(payload.data) ? payload.data : [];
  const isMint = BASE58_RE.test(mint);

  const solPools = all.filter((p) => {
    const x = p.token_x?.address;
    const y = p.token_y?.address;
    const hasMint = !isMint || x === mint || y === mint;
    const hasSol = x === NATIVE_SOL_MINT || y === NATIVE_SOL_MINT;
    return hasMint && hasSol && !p.is_blacklisted;
  });

  const token = pickToken(all, mint, solPools);
  const candidates = solPools.map(mapPool);
  const viable = candidates.filter((p) => p.tvl >= MIN_TVL);
  const ranked = (viable.length > 0 ? viable : candidates).sort(
    (a, b) => score(b) - score(a),
  );

  const limit = Math.max(1, opts.limit ?? 5);
  const pools = ranked.slice(0, limit);

  if (pools.length > 0) {
    // Recommend the best pool that is still meaningfully liquid (avoids tiny,
    // high-APR pools), then move it to the top so the ⭐ pool is first.
    const maxTvl = Math.max(...pools.map((p) => p.tvl));
    const liquid = pools.filter((p) => p.tvl >= maxTvl * 0.4);
    const pick = (liquid.length > 0 ? liquid : pools).reduce((best, p) =>
      score(p) > score(best) ? p : best,
    );
    pick.recommended = true;
    const idx = pools.indexOf(pick);
    if (idx > 0) {
      pools.splice(idx, 1);
      pools.unshift(pick);
    }
  }

  return { token, pools };
}

export interface OpenPositionRef {
  positionId: string;
  poolAddress: string;
  /** Realised PnL in SOL (from the Meteora data API) */
  pnlSol?: number;
  /** PnL in percent of deposits, in SOL terms */
  pnlPct?: number;
}

interface PortfolioPool {
  poolAddress?: string;
  listPositions?: string[];
  pnlSol?: number | string;
  pnlSolPctChange?: number | string;
}

/** Open DLMM position references (id + pool) for a wallet, via the data API. */
export async function fetchOpenPositions(
  walletAddress: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OpenPositionRef[]> {
  try {
    const res = await fetchImpl(
      `${DLMM_DATA_API}/portfolio/open?user=${encodeURIComponent(walletAddress)}`,
      { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as { pools?: PortfolioPool[] };
    const out: OpenPositionRef[] = [];
    for (const pool of payload.pools ?? []) {
      if (!pool.poolAddress) continue;
      const pnlSol = Number(pool.pnlSol);
      const pnlPct = Number(pool.pnlSolPctChange);
      for (const positionId of pool.listPositions ?? []) {
        out.push({
          positionId,
          poolAddress: pool.poolAddress,
          pnlSol: Number.isFinite(pnlSol) ? pnlSol : undefined,
          pnlPct: Number.isFinite(pnlPct) ? pnlPct : undefined,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface PoolTokens {
  base: TokenInfo & { name: string };
  quote: TokenInfo & { name: string };
}

const POOL_TOKEN_TTL = 10 * 60_000;
const poolTokenCache = new Map<string, { at: number; value: PoolTokens }>();

/** Real token symbol/name for a pool (from the DLMM data API), cached for 10 min. */
export async function fetchPoolTokens(
  poolAddress: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PoolTokens | null> {
  const cached = poolTokenCache.get(poolAddress);
  if (cached && Date.now() - cached.at < POOL_TOKEN_TTL) return cached.value;

  try {
    const res = await fetchImpl(`${DLMM_DATA_API}/pools/${encodeURIComponent(poolAddress)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const p = (await res.json()) as ApiPool;
    if (!p.token_x || !p.token_y) return null;
    const x = toDiscoveryToken(p.token_x);
    const y = toDiscoveryToken(p.token_y);
    const value: PoolTokens = {
      base: { mint: x.mint, decimals: x.decimals, symbol: x.symbol, name: x.name },
      quote: { mint: y.mint, decimals: y.decimals, symbol: y.symbol, name: y.name },
    };
    poolTokenCache.set(poolAddress, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}

export interface PositionPnlInfo {
  positionAddress: string;
  pnlSol?: number;
  pnlPct?: number;
  depositedSol?: number;
  withdrawnSol?: number;
  valueSol?: number;
  unclaimedFeesSol?: number;
}

interface ApiAmount {
  amount?: string;
  amountSol?: string | null;
  usd?: string;
}

interface ApiTotal {
  sol?: string | null;
  usd?: string;
}

interface ApiPositionPnl {
  positionAddress?: string;
  pnlSol?: number | string | null;
  pnlSolPctChange?: number | string | null;
  allTimeDeposits?: { total?: ApiTotal };
  allTimeWithdrawals?: { total?: ApiTotal };
  unrealizedPnl?: {
    balancesSol?: string | null;
    unclaimedFeeTokenX?: ApiAmount;
    unclaimedFeeTokenY?: ApiAmount;
  } | null;
}

function numOrUndef(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Per-position PnL (SOL-denominated) from the DLMM data API.
 * Keyed by position address (on-chain position pubkey).
 */
export async function fetchPositionPnl(
  poolAddress: string,
  walletAddress: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, PositionPnlInfo>> {
  const out = new Map<string, PositionPnlInfo>();
  try {
    const url =
      `${DLMM_DATA_API}/positions/${encodeURIComponent(poolAddress)}/pnl` +
      `?user=${encodeURIComponent(walletAddress)}&status=open&page_size=100`;
    const res = await fetchImpl(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return out;
    const payload = (await res.json()) as { positions?: ApiPositionPnl[] };
    for (const p of payload.positions ?? []) {
      if (!p.positionAddress) continue;
      const feeX = num(p.unrealizedPnl?.unclaimedFeeTokenX?.amountSol) ?? 0;
      const feeY = num(p.unrealizedPnl?.unclaimedFeeTokenY?.amountSol) ?? 0;
      out.set(p.positionAddress, {
        positionAddress: p.positionAddress,
        pnlSol: numOrUndef(p.pnlSol),
        pnlPct: numOrUndef(p.pnlSolPctChange),
        depositedSol: numOrUndef(p.allTimeDeposits?.total?.sol),
        withdrawnSol: numOrUndef(p.allTimeWithdrawals?.total?.sol),
        valueSol: numOrUndef(p.unrealizedPnl?.balancesSol),
        unclaimedFeesSol: feeX + feeY > 0 ? feeX + feeY : undefined,
      });
    }
  } catch {
    /* ignore */
  }
  return out;
}
