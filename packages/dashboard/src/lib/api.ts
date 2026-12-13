import type {
  ActivityEvent,
  BotConfig,
  FlipResult,
  Overview,
  PoolDiscovery,
  Position,
  Wallet,
} from "@autoreshape/core";

export type { ActivityEvent, BotConfig, FlipResult, Overview, PoolDiscovery, Position, Wallet };

async function req<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/api/bot${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return json as T;
}

export const api = {
  overview: () => req<Overview>("/overview"),
  pools: (token: string) => req<PoolDiscovery>(`/pools?token=${encodeURIComponent(token)}`),
  wallets: () => req<Wallet[]>("/wallets"),
  createWallet: (name: string) => req<Wallet>("/wallets", "POST", { name }),
  importWallet: (name: string, secret: string) =>
    req<Wallet>("/wallets/import", "POST", { name, secret }),
  renameWallet: (id: string, name: string) => req<Wallet>(`/wallets/${id}`, "PATCH", { name }),
  deleteWallet: (id: string) => req<{ ok: boolean }>(`/wallets/${id}`, "DELETE"),
  exportWallet: (id: string) => req<{ secret: string }>(`/wallets/${id}/export`, "POST"),
  openPosition: (payload: { walletId: string; poolAddress?: string; amount: number }) =>
    req<{ position: Position; signatures: string[]; dryRun: boolean }>("/positions/open", "POST", payload),
  flip: (id: string) => req<FlipResult>(`/positions/${id}/flip`, "POST"),
  close: (id: string) => req<{ signatures: string[]; dryRun: boolean }>(`/positions/${id}/close`, "POST"),
  pause: (id: string) => req<Position>(`/positions/${id}/pause`, "POST"),
  resume: (id: string) => req<Position>(`/positions/${id}/resume`, "POST"),
  setAutoFlip: (id: string, enabled: boolean) =>
    req<Position>(`/positions/${id}/autoflip`, "POST", { enabled }),
  setTakeProfit: (id: string, enabled: boolean) =>
    req<Position>(`/positions/${id}/takeprofit`, "POST", { enabled }),
  setStopLoss: (id: string, enabled: boolean) =>
    req<Position>(`/positions/${id}/stoploss`, "POST", { enabled }),
  config: () => req<BotConfig>("/config"),
  updateConfig: (patch: Partial<BotConfig>) => req<BotConfig>("/config", "PUT", patch),
  emergencyStop: () => req<{ emergencyStop: boolean }>("/emergency-stop", "POST"),
  activity: () => req<ActivityEvent[]>("/activity"),
  priceHistory: (pool?: string) =>
    req<Record<string, { t: number; price: number }[]>>(
      `/price-history${pool ? `?pool=${encodeURIComponent(pool)}` : ""}`,
    ),
};
