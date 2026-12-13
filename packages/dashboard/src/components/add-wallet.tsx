"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { refresh } from "../lib/dashboard-store";
import { Overlay, SheetHeader } from "./overlay";
import { Button, inputClass } from "./ui";

export function AddWalletSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName("");
      setSecret("");
      setError(null);
    }
  }, [open]);

  async function submit() {
    if (!name.trim()) return;
    setAdding(true);
    setError(null);
    try {
      if (secret.trim()) await api.importWallet(name.trim(), secret.trim());
      else await api.createWallet(name.trim());
      await refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Overlay open={open} onClose={onClose} label="Add wallet">
      <SheetHeader title="Add wallet" onClose={onClose} />
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {error ? (
          <div className="border border-fg px-3 py-1.5 text-[11px] text-fg">{error}</div>
        ) : null}
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.14em] text-dim">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Wallet name"
            aria-label="Wallet name"
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="block">
          <span className="text-[10px] uppercase tracking-[0.14em] text-dim">
            Private key / seed phrase
          </span>
          <input
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="Empty to generate a new wallet"
            aria-label="Private key or seed phrase"
            className={`mt-1 ${inputClass}`}
          />
          <span className="mt-1 block text-[10px] text-faint">
            Leave empty to generate a new keypair.
          </span>
        </label>
      </div>
      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-panel p-3">
        <Button variant="primary" onClick={submit} disabled={adding || !name.trim()} className="flex-1">
          {adding ? "Adding" : secret.trim() ? "Import wallet" : "Generate wallet"}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Overlay>
  );
}
