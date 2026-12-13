import { Keypair } from "@solana/web3.js";
import { randomUUID } from "node:crypto";
import {
  decryptSecret,
  encryptSecret,
  keypairFromBase58,
  keypairFromSeedPhrase,
  keypairToBase58,
  nowIso,
  StateStore,
  Wallet,
} from "@autoreshape/core";

export class WalletManager {
  constructor(
    private state: StateStore,
    private encryptionPassword: string,
  ) {}

  create(name: string): Wallet {
    const keypair = Keypair.generate();
    const wallet: Wallet = {
      id: randomUUID(),
      name: name.trim() || "Wallet",
      address: keypair.publicKey.toBase58(),
      encryptedSecretKey: encryptSecret(keypairToBase58(keypair), this.encryptionPassword),
      createdAt: nowIso(),
    };
    return this.state.addWallet(wallet);
  }

  import(name: string, secretInput: string): Wallet {
    const trimmed = secretInput.trim();
    const keypair = trimmed.includes(" ")
      ? keypairFromSeedPhrase(trimmed)
      : keypairFromBase58(trimmed);

    const wallet: Wallet = {
      id: randomUUID(),
      name: name.trim() || "Imported",
      address: keypair.publicKey.toBase58(),
      encryptedSecretKey: encryptSecret(keypairToBase58(keypair), this.encryptionPassword),
      createdAt: nowIso(),
    };
    return this.state.addWallet(wallet);
  }

  list(): Wallet[] {
    return this.state.listWallets();
  }

  get(id: string): Wallet | undefined {
    return this.state.getWallet(id);
  }

  rename(id: string, name: string): Wallet | undefined {
    return this.state.updateWallet(id, { name: name.trim() || "Wallet" });
  }

  delete(id: string): boolean {
    return this.state.deleteWallet(id);
  }

  signer(id: string): Keypair {
    const wallet = this.state.getWallet(id);
    if (!wallet) throw new Error(`Wallet ${id} not found`);
    const base58 = decryptSecret(wallet.encryptedSecretKey, this.encryptionPassword);
    return keypairFromBase58(base58);
  }

  exportBase58(id: string): string {
    const wallet = this.state.getWallet(id);
    if (!wallet) throw new Error(`Wallet ${id} not found`);
    return decryptSecret(wallet.encryptedSecretKey, this.encryptionPassword);
  }
}
