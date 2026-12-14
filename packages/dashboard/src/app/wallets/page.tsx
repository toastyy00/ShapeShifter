"use client";

import { useState } from "react";
import { api } from "../../lib/api";
import { refresh, useOverview } from "../../lib/dashboard-store";
import { compact } from "../../lib/format";
import { AddWalletSheet } from "../../components/add-wallet";
import { ConfirmDialog } from "../../components/overlay";
import { Menu } from "../../components/menu";
import { ExternalLink, Lock, Plus, X } from "../../components/icons";
import { AddrButton, Button, Empty, PageHeader } from "../../components/ui";

export default function WalletsPage() {
  const { overview, error } = useOverview();
  const [addOpen, setAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [exportId, setExportId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  if (!overview) {
    return error ? <Empty>Cannot reach bot API. Is the bot running?</Empty> : <div className="text-[11px] text-dim">loading</div>;
  }

  const wallets = overview.walletBalances;

  async function commitRename(id: string) {
    if (!editingName.trim()) {
      setEditingId(null);
      return;
    }
    await api.renameWallet(id, editingName.trim());
    setEditingId(null);
    await refresh();
  }

  async function doExport(id: string) {
    try {
      const { secret } = await api.exportWallet(id);
      setRevealed((r) => ({ ...r, [id]: secret }));
    } finally {
      setExportId(null);
    }
  }

  async function doDelete(id: string) {
    setDeleteId(null);
    await api.deleteWallet(id);
    await refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Wallets"
        sub={
          <span className="inline-flex items-center gap-1.5">
            <Lock size={12} />
            Encrypted at rest
          </span>
        }
        right={
          <Button variant="primary" className="desk:hidden" onClick={() => setAddOpen(true)}>
            <Plus size={16} />
            Add wallet
          </Button>
        }
      />

      <div className="hidden items-center justify-end desk:flex">
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          <Plus size={16} />
          Add wallet
        </Button>
      </div>

      {wallets.length === 0 ? (
        <Empty>No wallets yet. Add one to get started.</Empty>
      ) : (
        <div className="border border-line bg-panel">
          {wallets.map((w) => (
            <div key={w.walletId} className="border-b border-line px-4 py-3 last:border-b-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {editingId === w.walletId ? (
                    <input
                      autoFocus
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onBlur={() => void commitRename(w.walletId)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename(w.walletId);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      aria-label="Wallet name"
                      className="h-11 max-w-[180px] border border-line bg-bg px-2 text-base text-fg outline-none focus:border-line2 tab:h-8 tab:text-[13px]"
                    />
                  ) : (
                    <span className="truncate text-[13px] text-fg">{w.name}</span>
                  )}
                  <span className="text-[12px] text-muted">{compact(w.sol)} SOL</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    onClick={() => {
                      setEditingId(w.walletId);
                      setEditingName(w.name);
                    }}
                  >
                    Rename
                  </Button>
                  <Menu
                    label="Wallet actions"
                    items={[
                      {
                        label: "Export",
                        icon: <ExternalLink size={14} />,
                        onClick: () => setExportId(w.walletId),
                      },
                      {
                        label: "Delete",
                        icon: <X size={14} />,
                        danger: true,
                        onClick: () => setDeleteId(w.walletId),
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="mt-1">
                <AddrButton address={w.address} head={4} tail={4} label="Copy wallet address" />
              </div>

              {revealed[w.walletId] ? (
                <div className="mt-2 border border-fg bg-panel2 px-3 py-2 text-[11px] break-all text-muted">
                  <div className="mb-1 text-[9px] uppercase tracking-[0.12em] text-dim">secret key (base58)</div>
                  {revealed[w.walletId]}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <AddWalletSheet open={addOpen} onClose={() => setAddOpen(false)} />

      <ConfirmDialog
        open={exportId !== null}
        title="Export private key"
        message="This reveals the wallet's private key. Anyone with it controls the wallet. Delete the message after use."
        confirmLabel="Reveal key"
        onCancel={() => setExportId(null)}
        onConfirm={() => {
          if (exportId) void doExport(exportId);
        }}
      />

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete wallet"
        message="This is irreversible. The encrypted key will be removed from storage."
        confirmLabel="Delete wallet"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) void doDelete(deleteId);
        }}
      />
    </div>
  );
}
