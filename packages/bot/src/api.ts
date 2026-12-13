import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { discoverPoolsByToken, parseRuntimeSettings } from "@autoreshape/core";
import type { App } from "./app.js";
import { buildOverview } from "./overview.js";
import {
  openPosition,
  flipPosition,
  closePosition,
  setPositionPaused,
  setPositionAutoFlip,
  setPositionRisk,
} from "./actions.js";

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch (err) {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type",
  });
  res.end(payload);
}

type Route = {
  method: string;
  pattern: RegExp;
  handler: (req: IncomingMessage, res: ServerResponse, match: RegExpMatchArray) => Promise<void>;
};

export class ApiServer {
  private server?: Server;

  constructor(private app: App) {}

  async start(): Promise<void> {
    this.server = createServer((req, res) => void this.dispatch(req, res));
    const port = this.app.env.apiPort;
    this.server.listen(port, "127.0.0.1", () => {
      this.app.logger.info(`REST API listening on http://127.0.0.1:${port}`);
    });
  }

  stop(): void {
    this.server?.close();
  }

  private async dispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;

    const routes: Route[] = [
      { method: "GET", pattern: /^\/health$/, handler: async (_q, r) => sendJson(r, 200, { ok: true }) },
      { method: "GET", pattern: /^\/api\/overview$/, handler: async (_q, r) => sendJson(r, 200, await buildOverview(this.app)) },
      {
        method: "GET",
        pattern: /^\/api\/pools$/,
        handler: async (_q, r) => {
          const token = url.searchParams.get("token")?.trim();
          if (!token) throw new Error("token query param is required");
          sendJson(r, 200, await discoverPoolsByToken(token, { limit: 5 }));
        },
      },
      { method: "GET", pattern: /^\/api\/wallets$/, handler: async (_q, r) => sendJson(r, 200, this.app.wallets.list()) },
      {
        method: "POST",
        pattern: /^\/api\/wallets$/,
        handler: async (q, r) => {
          const body = await readBody(q);
          sendJson(r, 200, this.app.wallets.create(String(body.name ?? "")));
        },
      },
      {
        method: "POST",
        pattern: /^\/api\/wallets\/import$/,
        handler: async (q, r) => {
          const body = await readBody(q);
          if (!body.secret) throw new Error("secret is required");
          sendJson(r, 200, this.app.wallets.import(String(body.name ?? ""), String(body.secret)));
        },
      },
      {
        method: "PATCH",
        pattern: /^\/api\/wallets\/([^/]+)$/,
        handler: async (q, r, m) => {
          const body = await readBody(q);
          const wallet = this.app.wallets.rename(m[1], String(body.name ?? ""));
          if (!wallet) throw new Error("Wallet not found");
          sendJson(r, 200, wallet);
        },
      },
      {
        method: "DELETE",
        pattern: /^\/api\/wallets\/([^/]+)$/,
        handler: async (_q, r, m) => {
          if (!this.app.wallets.delete(m[1])) throw new Error("Wallet not found");
          sendJson(r, 200, { ok: true });
        },
      },
      {
        method: "POST",
        pattern: /^\/api\/wallets\/([^/]+)\/export$/,
        handler: async (_q, r, m) => sendJson(r, 200, { secret: this.app.wallets.exportBase58(m[1]) }),
      },
      { method: "GET", pattern: /^\/api\/positions$/, handler: async (_q, r) => sendJson(r, 200, await buildOverview(this.app)) },
      {
        method: "POST",
        pattern: /^\/api\/positions\/open$/,
        handler: async (q, r) => {
          const body = await readBody(q);
          if (!body.walletId) throw new Error("walletId is required");
          if (!body.amount || Number(body.amount) <= 0) throw new Error("amount is required");
          const result = await openPosition(this.app, {
            walletId: String(body.walletId),
            poolAddress: body.poolAddress ? String(body.poolAddress) : undefined,
            amountHuman: Number(body.amount),
          });
          sendJson(r, 200, result);
        },
      },
      { method: "POST", pattern: /^\/api\/positions\/([^/]+)\/flip$/, handler: async (_q, r, m) => sendJson(r, 200, await flipPosition(this.app, m[1])) },
      { method: "POST", pattern: /^\/api\/positions\/([^/]+)\/close$/, handler: async (_q, r, m) => sendJson(r, 200, await closePosition(this.app, m[1])) },
      { method: "POST", pattern: /^\/api\/positions\/([^/]+)\/pause$/, handler: async (_q, r, m) => sendJson(r, 200, setPositionPaused(this.app, m[1], true)) },
      { method: "POST", pattern: /^\/api\/positions\/([^/]+)\/resume$/, handler: async (_q, r, m) => sendJson(r, 200, setPositionPaused(this.app, m[1], false)) },
      {
        method: "POST",
        pattern: /^\/api\/positions\/([^/]+)\/autoflip$/,
        handler: async (q, r, m) => {
          const body = await readBody(q);
          sendJson(r, 200, setPositionAutoFlip(this.app, m[1], Boolean(body.enabled)));
        },
      },
      {
        method: "POST",
        pattern: /^\/api\/positions\/([^/]+)\/takeprofit$/,
        handler: async (q, r, m) => {
          const body = await readBody(q);
          sendJson(r, 200, setPositionRisk(this.app, m[1], { takeProfitEnabled: Boolean(body.enabled) }));
        },
      },
      {
        method: "POST",
        pattern: /^\/api\/positions\/([^/]+)\/stoploss$/,
        handler: async (q, r, m) => {
          const body = await readBody(q);
          sendJson(r, 200, setPositionRisk(this.app, m[1], { stopLossEnabled: Boolean(body.enabled) }));
        },
      },
      { method: "GET", pattern: /^\/api\/config$/, handler: async (_q, r) => sendJson(r, 200, this.app.config) },
      {
        method: "PUT",
        pattern: /^\/api\/config$/,
        handler: async (q, r) => {
          const body = await readBody(q);
          const before = this.app.config;
          const next = this.app.state.updateConfig(
            parseRuntimeSettings({ ...this.app.state.getConfig(), ...body }),
          );
          const fields: Array<[string, string]> = [
            ["defaultBinRange", "bin"],
            ["defaultFlipBins", "flip bins"],
            ["defaultTakeProfitPct", "TP"],
            ["defaultStopLossPct", "SL"],
            ["slippageBps", "slippage"],
            ["flipBufferBps", "buffer"],
            ["priorityFeeMicroLamports", "priority fee"],
            ["monitorIntervalMs", "monitor ms"],
            ["flipCooldownMs", "cooldown ms"],
            ["defaultPoolAddress", "pool"],
          ];
          const prev = before as unknown as Record<string, unknown>;
          const now = next as unknown as Record<string, unknown>;
          const changes: string[] = [];
          for (const [key, label] of fields) {
            if (prev[key] !== now[key]) {
              changes.push(key === "defaultPoolAddress" ? "pool set" : `${label} ${String(prev[key])}→${String(now[key])}`);
            }
          }
          this.app.addActivity({
            level: "info",
            category: "config",
            message: changes.length > 0 ? `Config · ${changes.join(", ")}` : "Config · saved",
          });
          sendJson(r, 200, next);
        },
      },
      {
        method: "POST",
        pattern: /^\/api\/emergency-stop$/,
        handler: async (_q, r) => {
          const next = this.app.state.updateConfig({ emergencyStop: !this.app.config.emergencyStop });
          this.app.addActivity({ level: "warn", category: "system", message: `Emergency stop ${next.emergencyStop ? "on" : "off"}` });
          sendJson(r, 200, { emergencyStop: next.emergencyStop });
        },
      },
      { method: "GET", pattern: /^\/api\/activity$/, handler: async (_q, r) => sendJson(r, 200, this.app.state.listActivity(100)) },
      {
        method: "GET",
        pattern: /^\/api\/price-history$/,
        handler: async (q, r) => {
          const pool = url.searchParams.get("pool") ?? undefined;
          sendJson(r, 200, this.app.getPriceHistory(pool));
        },
      },
    ];

    for (const route of routes) {
      if (route.method !== req.method) continue;
      const match = path.match(route.pattern);
      if (!match) continue;
      try {
        await route.handler(req, res, match);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  }
}
