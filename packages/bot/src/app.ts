import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import {
  buildConfig,
  createConnection,
  createLogger,
  defaultRuntimeSettings,
  DlmmService,
  loadEnv,
  parseRuntimeSettings,
  StateStore,
  type BotConfig,
  type ActivityCategory,
  type ActivityLevel,
  type Env,
  type Logger,
} from "@autoreshape/core";
import type { Connection } from "@solana/web3.js";
import { WalletManager } from "./walletManager.js";
import { Notifier } from "./notify.js";
import { Monitor } from "./monitor.js";
import { ApiServer } from "./api.js";
import type { BotContext } from "./telegram.js";

export class App {
  readonly env: Env;
  readonly logger: Logger;
  readonly connection: Connection;
  readonly state: StateStore;
  readonly dlmm: DlmmService;
  readonly wallets: WalletManager;
  readonly monitor: Monitor;
  readonly api: ApiServer;
  bot?: import("grammy").Bot<BotContext>;
  notify?: Notifier<BotContext>;

  private locks = new Map<string, Promise<unknown>>();
  private priceHistory = new Map<string, { t: number; price: number }[]>();
  private readonly maxPricePoints = 180;

  constructor() {
    this.env = loadEnv();
    this.logger = createLogger();
    this.connection = createConnection(this.env.rpcUrl);

    const dataDir = this.resolveDataDir();
    this.state = new StateStore(dataDir, defaultRuntimeSettings());

    this.dlmm = new DlmmService({
      connection: this.connection,
      cluster: this.env.cluster,
      getConfig: () => this.config,
    });

    this.wallets = new WalletManager(this.state, this.env.encryptionPassword);
    this.monitor = new Monitor(this);
    this.api = new ApiServer(this);
  }

  private resolveDataDir(): string {
    if (process.env.DATA_DIR) return resolve(process.env.DATA_DIR);
    const moduleDir = dirname(fileURLToPath(import.meta.url));
    return join(moduleDir, "..", "..", "..", "data");
  }

  get config(): BotConfig {
    const runtime = parseRuntimeSettings(this.state.getConfig());
    return buildConfig(this.env, runtime);
  }

  addActivity(input: {
    level: ActivityLevel;
    category: ActivityCategory;
    message: string;
    walletId?: string;
    positionId?: string;
    txSignature?: string;
  }): void {
    this.state.addActivity(input);
  }

  /** Serializes operations per logical key (e.g. a position id) to avoid races. */
  runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.locks.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }

  recordPrice(pool: string, price: number): void {
    if (!Number.isFinite(price) || price <= 0) return;
    const points = this.priceHistory.get(pool) ?? [];
    points.push({ t: Date.now(), price });
    if (points.length > this.maxPricePoints) points.splice(0, points.length - this.maxPricePoints);
    this.priceHistory.set(pool, points);
  }

  getPriceHistory(pool?: string): Record<string, { t: number; price: number }[]> {
    if (pool) {
      const points = this.priceHistory.get(pool);
      return points ? { [pool]: points } : {};
    }
    return Object.fromEntries(this.priceHistory.entries());
  }

  async start(): Promise<void> {
    const { setupTelegram } = await import("./telegram.js");
    this.bot = await setupTelegram(this);
    this.notify = new Notifier(this.bot, this.env.allowedUserIds);

    this.monitor.start();
    await this.api.start();
    this.logger.info("Bot started", {
      dryRun: this.config.dryRun,
      emergencyStop: this.config.emergencyStop,
      cluster: this.env.cluster,
      apiPort: this.env.apiPort,
    });
  }
}
