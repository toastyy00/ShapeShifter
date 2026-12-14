import type { PoolDiscovery } from "@autoreshape/core";
import { api } from "./api";

const DATA_API = "https://dlmm.datapi.meteora.ag";
const SOL_MINT = "So11111111111111111111111111111111111111112";
const CACHE_TTL = 30_000;

export const LOW_TVL_USD = 10_000;
export const HIGH_BIN_STEP = 200;
export const MIN_POOL_TVL_USD = 500;

export interface PoolToken {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
}

export interface PoolRow {
  address: string;
  name: string;
  baseToken: PoolToken;
  quoteToken: PoolToken;
  binStep: number;
  baseFeePct: number;
  tvl: number;
  volume24h: number;
  fees24h: number;
  feeTvlRatio24h: number;
  currentPrice: number;
  isBlacklisted: boolean;
  isDefault: boolean;
  recommended: boolean;
  source: "direct" | "fallback";
}

interface ApiToken {
  address?: string;
  symbol?: string;
  name?: string;
  decimals?: number;
}

interface ApiPool {
  address?: string;
  name?: string;
  token_x?: ApiToken;
  token_y?: ApiToken;
  pool_config?: { bin_step?: number; base_fee_pct?: number };
  tvl?: number;
  current_price?: number;
  volume?: Record<string, number>;
  fees?: Record<string, number>;
  fee_tvl_ratio?: Record<string, number>;
  is_blacklisted?: boolean;
}

interface ApiResponse {
  data?: ApiPool[];
}

function n(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function token(t: ApiToken | undefined): PoolToken {
  return {
    mint: t?.address ?? "",
    symbol: (t?.symbol || t?.address?.slice(0, 6) || "?").trim(),
    name: (t?.name || t?.symbol || t?.address?.slice(0, 6) || "?").trim(),
    decimals: t?.decimals ?? 9,
  };
}

function isSolPool(p: ApiPool): boolean {
  return (
    p.token_x?.address === SOL_MINT ||
    p.token_y?.address === SOL_MINT
  );
}

function mapPool(p: ApiPool, defaultPool: string, source: "direct" | "fallback"): PoolRow | null {
  if (!p.address || !p.token_x || !p.token_y) return null;
  if (p.is_blacklisted) return null;
  if (!isSolPool(p)) return null;
  if (n(p.tvl) < MIN_POOL_TVL_USD && p.address !== defaultPool) return null;
  const baseToken = token(p.token_x);
  const quoteToken = token(p.token_y);
  return {
    address: p.address,
    name: p.name ?? `${baseToken.symbol}-${quoteToken.symbol}`,
    baseToken,
    quoteToken,
    binStep: n(p.pool_config?.bin_step),
    baseFeePct: n(p.pool_config?.base_fee_pct),
    tvl: n(p.tvl),
    volume24h: n(p.volume?.["24h"]),
    fees24h: n(p.fees?.["24h"]),
    feeTvlRatio24h: n(p.fee_tvl_ratio?.["24h"]),
    currentPrice: n(p.current_price),
    isBlacklisted: false,
    isDefault: p.address === defaultPool,
    recommended: false,
    source,
  };
}

function fromDiscovery(discovery: PoolDiscovery, defaultPool: string): PoolRow[] {
  return discovery.pools
    .filter((p) => p.address === defaultPool || p.tvl >= MIN_POOL_TVL_USD)
    .map((p) => ({
    address: p.address,
    name: p.name,
    baseToken: { ...p.baseToken, name: p.baseToken.symbol },
    quoteToken: { ...p.quoteToken, name: p.quoteToken.symbol },
    binStep: p.binStep,
    baseFeePct: p.baseFeePct,
    tvl: p.tvl,
    volume24h: p.volume24h,
    fees24h: p.fees24h,
    feeTvlRatio24h: p.feeTvlRatio24h,
    currentPrice: p.currentPrice,
    isBlacklisted: false,
    isDefault: p.address === defaultPool,
    recommended: p.recommended,
    source: "fallback" as const,
  }));
}

async function fetchDirect(mint: string): Promise<ApiPool[]> {
  const url =
    `${DATA_API}/pools?query=${encodeURIComponent(mint)}` +
    `&page_size=40&sort_by=tvl:desc`;
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("Meteora is rate limiting requests. Try again shortly.");
    throw new Error(`Pool search failed (HTTP ${res.status})`);
  }
  const payload = (await res.json().catch(() => ({}))) as ApiResponse;
  return Array.isArray(payload.data) ? payload.data : [];
}

async function fetchDefault(mint: string, defaultPool: string): Promise<PoolRow | null> {
  if (!defaultPool) return null;
  try {
    const res = await fetch(`${DATA_API}/pools/${encodeURIComponent(defaultPool)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch(() => ({}))) as ApiPool & { data?: ApiPool };
    return mapPool(payload.data ?? payload, defaultPool, "direct");
  } catch {
    return null;
  }
}

const cache = new Map<string, { at: number; pools: PoolRow[]; limited: boolean }>();
const inflight = new Map<string, Promise<{ pools: PoolRow[]; limited: boolean }>>();

export async function discoverPoolsForNewPosition(
  mint: string,
  defaultPool = "",
): Promise<{ pools: PoolRow[]; limited: boolean }> {
  const query = mint.trim();
  if (!query) throw new Error("Token address is required");
  const key = `${query}|${defaultPool}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return { pools: cached.pools, limited: cached.limited };
  }
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async () => {
    let rows: PoolRow[] = [];
    let directError: unknown = null;
    let limited = false;

    try {
      const data = await fetchDirect(query);
      rows = data
        .map((p) => mapPool(p, defaultPool, "direct"))
        .filter((p): p is PoolRow => p !== null);
    } catch (err) {
      directError = err;
    }

    if (rows.length === 0) {
      try {
        const fallback = await api.pools(query);
        rows = fromDiscovery(fallback, defaultPool);
        limited = true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : directError instanceof Error
              ? directError.message
              : "Pool search failed";
        throw new Error(message);
      }
    }

    if (defaultPool && !rows.some((p) => p.address === defaultPool)) {
      const detail = await fetchDefault(query, defaultPool);
      if (detail) rows.unshift(detail);
    }

    if (rows.length > 0 && !rows.some((p) => p.recommended)) {
      const liquid = rows.filter((p) => p.tvl >= LOW_TVL_USD);
      const candidates = liquid.length > 0 ? liquid : rows;
      const pick = candidates.reduce(
        (best, p) => (p.feeTvlRatio24h > best.feeTvlRatio24h ? p : best),
        candidates[0],
      );
      rows = rows.map((p) => ({ ...p, recommended: p.address === pick.address }));
    }

    const result = { pools: rows, limited };
    cache.set(key, { at: Date.now(), ...result });
    return result;
  })().finally(() => inflight.delete(key));

  inflight.set(key, task);
  return task;
}
