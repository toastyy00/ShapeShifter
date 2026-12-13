import { wib } from "./time.js";

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

function currentLevel(): number {
  const fromEnv = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return LEVEL_ORDER[fromEnv as Level] ?? LEVEL_ORDER.info;
}

function format(level: Level, msg: string, meta?: Record<string, unknown>): string {
  const metaStr = meta && Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
  return `${wib()} [${level.toUpperCase()}] ${msg}${metaStr}`;
}

export function createLogger(): Logger {
  return {
    debug: (msg, meta) => {
      if (LEVEL_ORDER.debug >= currentLevel()) console.debug(format("debug", msg, meta));
    },
    info: (msg, meta) => {
      if (LEVEL_ORDER.info >= currentLevel()) console.info(format("info", msg, meta));
    },
    warn: (msg, meta) => {
      if (LEVEL_ORDER.warn >= currentLevel()) console.warn(format("warn", msg, meta));
    },
    error: (msg, meta) => {
      if (LEVEL_ORDER.error >= currentLevel()) console.error(format("error", msg, meta));
    },
  };
}
