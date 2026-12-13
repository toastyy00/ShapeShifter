import { z } from "zod";
import type { BotConfig, Cluster } from "./types.js";

const envSchema = z.object({
  RPC_URL: z.string().url(),
  CLUSTER: z.enum(["mainnet-beta", "devnet"]).default("mainnet-beta"),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  ALLOWED_USER_IDS: z.string().default(""),
  ENCRYPTION_PASSWORD: z.string().min(1),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DASHBOARD_URL: z.string().default("http://localhost:3000"),
});

export interface Env {
  rpcUrl: string;
  cluster: Cluster;
  telegramBotToken: string;
  allowedUserIds: number[];
  encryptionPassword: string;
  apiPort: number;
  dashboardUrl: string;
}

export function loadEnv(env: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.parse(env);
  const allowedUserIds = parsed.ALLOWED_USER_IDS.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number(s))
    .filter((n) => Number.isInteger(n) && n > 0);
  return {
    rpcUrl: parsed.RPC_URL,
    cluster: parsed.CLUSTER,
    telegramBotToken: parsed.TELEGRAM_BOT_TOKEN,
    allowedUserIds,
    encryptionPassword: parsed.ENCRYPTION_PASSWORD,
    apiPort: parsed.API_PORT,
    dashboardUrl: parsed.DASHBOARD_URL,
  };
}

export type RuntimeSettings = Pick<
  BotConfig,
  | "dryRun"
  | "emergencyStop"
  | "monitorIntervalMs"
  | "flipCooldownMs"
  | "flipBufferBps"
  | "defaultPoolAddress"
  | "defaultBinRange"
  | "defaultFlipBins"
  | "defaultTakeProfitPct"
  | "defaultStopLossPct"
  | "defaultTrailingStop"
  | "priorityFeeMicroLamports"
  | "slippageBps"
>;

const runtimeSettingsSchema = z.object({
  dryRun: z.boolean(),
  emergencyStop: z.boolean(),
  monitorIntervalMs: z.number().int().positive(),
  flipCooldownMs: z.number().int().nonnegative(),
  flipBufferBps: z.number().int().min(0).max(1000),
  defaultPoolAddress: z.string(),
  defaultBinRange: z.number().int().positive(),
  defaultFlipBins: z.number().int().positive(),
  defaultTakeProfitPct: z.number().positive(),
  defaultStopLossPct: z.number().nonnegative(),
  defaultTrailingStop: z.boolean(),
  priorityFeeMicroLamports: z.number().int().nonnegative(),
  slippageBps: z.number().int().nonnegative(),
});

export function defaultRuntimeSettings(): RuntimeSettings {
  return {
    dryRun: true,
    emergencyStop: false,
    monitorIntervalMs: 15_000,
    flipCooldownMs: 60_000,
    flipBufferBps: 50,
    defaultPoolAddress: "",
    defaultBinRange: 70,
    defaultFlipBins: 14,
    defaultTakeProfitPct: 10,
    defaultStopLossPct: 0,
    defaultTrailingStop: false,
    priorityFeeMicroLamports: 0,
    slippageBps: 100,
  };
}

export function parseRuntimeSettings(input: unknown): RuntimeSettings {
  return runtimeSettingsSchema.parse(input);
}

export function buildConfig(env: Env, runtime: RuntimeSettings): BotConfig {
  return {
    rpcUrl: env.rpcUrl,
    cluster: env.cluster,
    apiPort: env.apiPort,
    dashboardUrl: env.dashboardUrl,
    ...runtime,
  };
}
