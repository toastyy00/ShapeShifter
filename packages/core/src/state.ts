import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  ActivityEvent,
  ActivityLevel,
  ActivityCategory,
  Position,
  Wallet,
} from "./types.js";
import { nowIso, wib } from "./time.js";
import type { RuntimeSettings } from "./config.js";

interface StateShape {
  wallets: Wallet[];
  positions: Position[];
}

const MAX_ACTIVITY = 300;

function atomicWrite(filePath: string, data: string): void {
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, data, "utf8");
  renameSync(tmp, filePath);
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (existsSync(filePath)) {
      return JSON.parse(readFileSync(filePath, "utf8")) as T;
    }
  } catch {
    // fall through to fallback on corrupt file
  }
  return fallback;
}

export class StateStore {
  private configPath: string;
  private statePath: string;
  private activityPath: string;
  private configCache: RuntimeSettings | null = null;
  private stateCache: StateShape | null = null;
  private activityCache: ActivityEvent[] | null = null;

  constructor(dataDir: string, initialSettings: RuntimeSettings) {
    mkdirSync(dataDir, { recursive: true });
    this.configPath = join(dataDir, "config.json");
    this.statePath = join(dataDir, "state.json");
    this.activityPath = join(dataDir, "activity.json");

    if (!existsSync(this.configPath)) {
      this.configCache = initialSettings;
      this.persistConfig(initialSettings);
    }
    if (!existsSync(this.statePath)) {
      this.stateCache = { wallets: [], positions: [] };
      this.persistState(this.stateCache);
    }
    if (!existsSync(this.activityPath)) {
      this.activityCache = [];
      this.persistActivity(this.activityCache);
    }
  }

  private persistConfig(config: RuntimeSettings): void {
    mkdirSync(dirname(this.configPath), { recursive: true });
    atomicWrite(this.configPath, JSON.stringify(config, null, 2));
  }
  private persistState(state: StateShape): void {
    mkdirSync(dirname(this.statePath), { recursive: true });
    atomicWrite(this.statePath, JSON.stringify(state, null, 2));
  }
  private persistActivity(activity: ActivityEvent[]): void {
    mkdirSync(dirname(this.activityPath), { recursive: true });
    atomicWrite(this.activityPath, JSON.stringify(activity, null, 2));
  }

  // ── Config ───────────────────────────────────────────────
  getConfig(): RuntimeSettings {
    if (!this.configCache) {
      this.configCache = readJson(this.configPath, null as unknown as RuntimeSettings);
    }
    return this.configCache;
  }

  updateConfig(patch: Partial<RuntimeSettings>): RuntimeSettings {
    const next = { ...this.getConfig(), ...patch };
    this.configCache = next;
    this.persistConfig(next);
    return next;
  }

  // ── Wallets ──────────────────────────────────────────────
  private state(): StateShape {
    if (!this.stateCache) {
      this.stateCache = readJson(this.statePath, { wallets: [], positions: [] });
    }
    return this.stateCache;
  }

  listWallets(): Wallet[] {
    return [...this.state().wallets];
  }

  getWallet(id: string): Wallet | undefined {
    return this.state().wallets.find((w) => w.id === id);
  }

  getWalletByAddress(address: string): Wallet | undefined {
    return this.state().wallets.find((w) => w.address === address);
  }

  addWallet(wallet: Wallet): Wallet {
    const s = this.state();
    s.wallets.push(wallet);
    this.persistState(s);
    return wallet;
  }

  updateWallet(id: string, patch: Partial<Omit<Wallet, "id">>): Wallet | undefined {
    const s = this.state();
    const idx = s.wallets.findIndex((w) => w.id === id);
    if (idx === -1) return undefined;
    s.wallets[idx] = { ...s.wallets[idx], ...patch };
    this.persistState(s);
    return s.wallets[idx];
  }

  deleteWallet(id: string): boolean {
    const s = this.state();
    const before = s.wallets.length;
    s.wallets = s.wallets.filter((w) => w.id !== id);
    this.persistState(s);
    return s.wallets.length < before;
  }

  // ── Positions ────────────────────────────────────────────
  listPositions(): Position[] {
    return [...this.state().positions];
  }

  getPosition(id: string): Position | undefined {
    return this.state().positions.find((p) => p.id === id);
  }

  addPosition(position: Position): Position {
    const s = this.state();
    s.positions.push(position);
    this.persistState(s);
    return position;
  }

  updatePosition(id: string, patch: Partial<Omit<Position, "id">>): Position | undefined {
    const s = this.state();
    const idx = s.positions.findIndex((p) => p.id === id);
    if (idx === -1) return undefined;
    s.positions[idx] = { ...s.positions[idx], ...patch };
    this.persistState(s);
    return s.positions[idx];
  }

  deletePosition(id: string): boolean {
    const s = this.state();
    const before = s.positions.length;
    s.positions = s.positions.filter((p) => p.id !== id);
    this.persistState(s);
    return s.positions.length < before;
  }

  // ── Activity ─────────────────────────────────────────────
  listActivity(limit = 50): ActivityEvent[] {
    if (!this.activityCache) {
      this.activityCache = readJson(this.activityPath, [] as ActivityEvent[]);
    }
    return [...this.activityCache].slice(-limit).reverse();
  }

  addActivity(input: {
    level: ActivityLevel;
    category: ActivityCategory;
    message: string;
    walletId?: string;
    positionId?: string;
    txSignature?: string;
  }): ActivityEvent {
    if (!this.activityCache) {
      this.activityCache = readJson(this.activityPath, [] as ActivityEvent[]);
    }
    const event: ActivityEvent = {
      id: randomUUID(),
      tsIso: nowIso(),
      tsWib: wib(),
      level: input.level,
      category: input.category,
      message: input.message,
      walletId: input.walletId,
      positionId: input.positionId,
      txSignature: input.txSignature,
    };
    this.activityCache.push(event);
    if (this.activityCache.length > MAX_ACTIVITY) {
      this.activityCache = this.activityCache.slice(-MAX_ACTIVITY);
    }
    this.persistActivity(this.activityCache);
    return event;
  }
}
