import { Keypair, Connection, PublicKey, Transaction, ComputeBudgetProgram, sendAndConfirmTransaction, Commitment } from "@solana/web3.js";
import { getMint, getAssociatedTokenAddressSync, getAccount } from "@solana/spl-token";
import * as bip39 from "bip39";
import { derivePath } from "ed25519-hd-key";
import bs58 from "bs58";
import BN from "bn.js";
import { Cluster } from "./types.js";

export const SOL_DECIMALS = 9;
export const NATIVE_SOL_MINT = "So11111111111111111111111111111111111111112";

export function createConnection(rpcUrl: string, commitment: Commitment = "confirmed"): Connection {
  return new Connection(rpcUrl, {
    commitment,
    confirmTransactionInitialTimeout: 120_000,
  });
}

/** Validates and normalizes a secret key input (base58 seed or 64-byte secret). */
export function keypairFromBase58(input: string): Keypair {
  const bytes = bs58.decode(input.trim());
  if (bytes.length === 32) return Keypair.fromSeed(bytes);
  if (bytes.length === 64) return Keypair.fromSecretKey(bytes);
  throw new Error("Invalid private key length (expected 32-byte seed or 64-byte secret key)");
}

export function keypairFromSeedPhrase(phrase: string): Keypair {
  const normalized = phrase.trim().toLowerCase().replace(/\s+/g, " ");
  if (!bip39.validateMnemonic(normalized)) {
    throw new Error("Invalid seed phrase (BIP-39 mnemonic)");
  }
  const seed = bip39.mnemonicToSeedSync(normalized);
  const derived = derivePath("m/44'/501'/0'/0'", seed.toString("hex"));
  return Keypair.fromSeed(derived.key);
}

export function keypairToBase58(keypair: Keypair): string {
  return bs58.encode(keypair.secretKey);
}

/** Convert a human-readable amount to raw base units (BN). */
export function toRawAmount(human: number, decimals: number): BN {
  const scaled = Math.floor(human * 10 ** decimals);
  return new BN(scaled.toString());
}

export function toHumanAmount(raw: BN | string, decimals: number): number {
  return Number(raw.toString()) / 10 ** decimals;
}

const KNOWN_TOKENS: Record<string, { symbol: string; decimals: number }> = {
  [NATIVE_SOL_MINT]: { symbol: "SOL", decimals: 9 },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", decimals: 6 },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", decimals: 6 },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: "BONK", decimals: 5 },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { symbol: "mSOL", decimals: 9 },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { symbol: "JitoSOL", decimals: 9 },
};

export function knownToken(mint: string): { symbol: string; decimals: number } | null {
  return KNOWN_TOKENS[mint] ?? null;
}

export async function getTokenDecimals(connection: Connection, mint: PublicKey): Promise<number> {
  const known = knownToken(mint.toBase58());
  if (known) return known.decimals;
  const info = await getMint(connection, mint);
  return info.decimals;
}

/** Human-readable SOL balance for an account. */
export async function getSolBalance(connection: Connection, owner: PublicKey): Promise<number> {
  const lamports = await connection.getBalance(owner);
  return lamports / 10 ** SOL_DECIMALS;
}

export async function getTokenBalance(connection: Connection, owner: PublicKey, mint: PublicKey): Promise<BN> {
  if (mint.toBase58() === NATIVE_SOL_MINT) {
    const lamports = await connection.getBalance(owner);
    return new BN(lamports.toString());
  }
  const ata = getAssociatedTokenAddressSync(mint, owner, true);
  try {
    const account = await getAccount(connection, ata);
    return new BN(account.amount.toString());
  } catch {
    return new BN(0);
  }
}

export interface SendOptions {
  dryRun: boolean;
  priorityFeeMicroLamports?: number;
}

/** Signs and submits a list of transactions, or simulates them in dry-run mode. */
export async function sendTransactions(
  connection: Connection,
  txs: Transaction[],
  signers: Keypair[],
  options: SendOptions,
): Promise<{ signatures: string[]; dryRun: boolean }> {
  const signatures: string[] = [];

  for (const tx of txs) {
    if (options.priorityFeeMicroLamports && options.priorityFeeMicroLamports > 0) {
      tx.add(
        ComputeBudgetProgram.setComputeUnitPrice({
          microLamports: options.priorityFeeMicroLamports,
        }),
      );
    }

    if (options.dryRun) {
      const sim = await connection.simulateTransaction(tx, signers);
      if (sim.value.err) {
        throw new Error(`Simulation failed: ${JSON.stringify(sim.value.err)}`);
      }
      signatures.push(`sim:${tx.signature ?? "unknown"}`);
    } else {
      const signature = await sendAndConfirmTransaction(connection, tx, signers, {
        commitment: "confirmed",
      });
      signatures.push(signature);
    }
  }

  return { signatures, dryRun: options.dryRun };
}
