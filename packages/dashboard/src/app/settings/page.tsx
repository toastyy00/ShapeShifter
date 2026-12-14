"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { BotConfig } from "@autoreshape/core";
import { api } from "../../lib/api";
import { refresh, toggleDryRun, toggleEmergencyStop, useOverview } from "../../lib/dashboard-store";
import { ChevronDown, ChevronRight } from "../../components/icons";
import { Button, Empty, PageHeader, Toggle, cx } from "../../components/ui";

const settingsInputClass =
  "w-full border border-line bg-bg px-2.5 py-2 text-base text-fg outline-none placeholder:text-faint focus:border-line2 tab:py-1.5 tab:text-[14px]";

type Form = Record<string, string>;

function toForm(c: BotConfig): Form {
  return {
    defaultPoolAddress: c.defaultPoolAddress,
    defaultBinRange: String(c.defaultBinRange),
    defaultFlipBins: String(c.defaultFlipBins),
    defaultTakeProfitPct: String(c.defaultTakeProfitPct),
    defaultStopLossPct: String(c.defaultStopLossPct),
    slippageBps: String(c.slippageBps),
    flipBufferBps: String(c.flipBufferBps),
    priorityFeeMicroLamports: String(c.priorityFeeMicroLamports),
    monitorIntervalSec: String(Math.round(c.monitorIntervalMs / 1000)),
    flipCooldownSec: String(Math.round(c.flipCooldownMs / 1000)),
  };
}

function Section({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left"
      >
        <span className="text-[11px] uppercase tracking-[0.14em] text-dim">{title}</span>
        <span className="text-dim" aria-hidden="true">
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>
      {open ? <div className="px-3 pb-3">{children}</div> : null}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  unit,
  helper,
  inputMode = "decimal",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  helper?: string;
  inputMode?: "decimal" | "text";
}) {
  return (
    <label className="block min-w-0">
      <span className="text-[11px] text-muted">{label}</span>
      <div className="relative mt-1">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode={inputMode}
          className={cx(settingsInputClass, unit ? "pr-12" : "")}
        />
        {unit ? (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-faint">
            {unit}
          </span>
        ) : null}
      </div>
      {helper ? <span className="mt-1 block text-[11px] text-faint">{helper}</span> : null}
    </label>
  );
}

export default function SettingsPage() {
  const { overview, error } = useOverview();
  const [form, setForm] = useState<Form | null>(null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({
    safety: true,
    position: true,
    exit: true,
    execution: false,
    timing: false,
    system: false,
  });

  useEffect(() => {
    if (overview && form === null) {
      const initial = toForm(overview.config);
      setForm(initial);
      setBaseline(JSON.stringify(initial));
    }
  }, [overview, form]);

  if (!overview || !form) {
    return error ? <Empty>Cannot reach bot API. Is the bot running?</Empty> : <div className="text-[11px] text-dim">loading</div>;
  }

  const dry = overview.config.dryRun;
  const stop = overview.config.emergencyStop;
  const dirty = baseline !== null && JSON.stringify(form) !== baseline;

  function set(key: string, value: string) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function save() {
    if (!form) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const patch: Partial<BotConfig> = {
        defaultPoolAddress: form.defaultPoolAddress,
        defaultBinRange: Number(form.defaultBinRange),
        defaultFlipBins: Number(form.defaultFlipBins),
        defaultTakeProfitPct: Number(form.defaultTakeProfitPct),
        defaultStopLossPct: Number(form.defaultStopLossPct),
        slippageBps: Number(form.slippageBps),
        flipBufferBps: Number(form.flipBufferBps),
        priorityFeeMicroLamports: Number(form.priorityFeeMicroLamports),
        monitorIntervalMs: Math.max(1, Math.round(Number(form.monitorIntervalSec))) * 1000,
        flipCooldownMs: Math.max(0, Math.round(Number(form.flipCooldownSec))) * 1000,
      };
      const updated = await api.updateConfig(patch);
      const next = toForm(updated);
      setForm(next);
      setBaseline(JSON.stringify(next));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    if (baseline === null) return;
    setErrorMsg(null);
    setForm(JSON.parse(baseline) as Form);
  }

  const toggle = (key: string) => setOpen((o) => ({ ...o, [key]: !o[key] }));

  return (
    <div className="space-y-4 pb-16">
      <PageHeader title="Settings" sub={saved ? "saved" : undefined} />

      {errorMsg ? (
        <div className="border border-fg px-3 py-1.5 text-[12px] text-fg">{errorMsg}</div>
      ) : null}

      <div className="border border-line bg-panel">
        <Section title="Controls" open={open.safety} onToggle={() => toggle("safety")}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] text-fg">{dry ? "Dry-run" : "Live"}</div>
                <div className="text-[11px] text-faint">
                  {dry ? "Simulates transactions instead of sending them." : "Sends real on-chain transactions."}
                </div>
              </div>
              <Toggle
                label={dry ? "Dry-run" : "Live"}
                on={dry}
                onClick={() => void toggleDryRun()}
                className="!text-[12px]"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] text-fg">Emergency stop</div>
                <div className="text-[11px] text-faint">
                  Halts the monitor: no auto flips or take-profit/stop-loss until disabled.
                </div>
              </div>
              <Toggle
                label={stop ? "On" : "Off"}
                on={stop}
                onClick={() => void toggleEmergencyStop()}
                className="!text-[12px]"
              />
            </div>
          </div>
        </Section>

        <Section title="Position" open={open.position} onToggle={() => toggle("position")}>
          <div className="grid grid-cols-1 gap-3 tab:grid-cols-2">
            <Field
              label="Default pool address"
              value={form.defaultPoolAddress}
              onChange={(v) => set("defaultPoolAddress", v)}
              inputMode="text"
              helper="Used when a new position has no pool selected."
            />
            <Field label="Bin range" value={form.defaultBinRange} onChange={(v) => set("defaultBinRange", v)} unit="bins" />
            <Field
              label="Flip trigger"
              value={form.defaultFlipBins}
              onChange={(v) => set("defaultFlipBins", v)}
              unit="bins"
              helper="Auto-flip fires after this many bins of adverse movement."
            />
          </div>
        </Section>

        <Section title="Exit rules" open={open.exit} onToggle={() => toggle("exit")}>
          <div className="grid grid-cols-1 gap-3 tab:grid-cols-2">
            <Field label="Take profit" value={form.defaultTakeProfitPct} onChange={(v) => set("defaultTakeProfitPct", v)} unit="%" />
            <Field
              label="Stop loss"
              value={form.defaultStopLossPct}
              onChange={(v) => set("defaultStopLossPct", v)}
              unit="%"
              helper="0 = off"
            />
          </div>
        </Section>

        <Section title="Execution" open={open.execution} onToggle={() => toggle("execution")}>
          <div className="grid grid-cols-1 gap-3 tab:grid-cols-2">
            <Field label="Slippage" value={form.slippageBps} onChange={(v) => set("slippageBps", v)} unit="bps" />
            <Field
              label="Flip buffer"
              value={form.flipBufferBps}
              onChange={(v) => set("flipBufferBps", v)}
              unit="bps"
              helper="Legacy, not applied by the current flip."
            />
            <Field
              label="Priority fee"
              value={form.priorityFeeMicroLamports}
              onChange={(v) => set("priorityFeeMicroLamports", v)}
              unit="µlamports"
            />
          </div>
        </Section>

        <Section title="Timing" open={open.timing} onToggle={() => toggle("timing")}>
          <div className="grid grid-cols-1 gap-3 tab:grid-cols-2">
            <Field
              label="Monitor interval"
              value={form.monitorIntervalSec}
              onChange={(v) => set("monitorIntervalSec", v)}
              unit="sec"
            />
            <Field
              label="Flip cooldown"
              value={form.flipCooldownSec}
              onChange={(v) => set("flipCooldownSec", v)}
              unit="sec"
            />
          </div>
        </Section>

        <Section title="System info" open={open.system} onToggle={() => toggle("system")}>
          <dl className="grid grid-cols-1 gap-2 text-[12px] md:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-muted">RPC</dt>
              <dd className="truncate text-fg">{overview.config.rpcUrl}</dd>
            </div>
            <div>
              <dt className="text-muted">Cluster</dt>
              <dd className="text-fg">
                {overview.config.cluster === "mainnet-beta" ? "mainnet" : overview.config.cluster}
              </dd>
            </div>
          </dl>
        </Section>
      </div>

      <div className="sticky bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-2 border border-line bg-panel px-3 py-2 tab:bottom-0">
        <span className="text-[11px] uppercase tracking-[0.12em] text-dim">
          {dirty ? "Unsaved changes" : "Up to date"}
        </span>
        <div className="flex gap-2">
          <Button onClick={reset} disabled={!dirty || saving} className="!text-[12px]">
            Reset
          </Button>
          <Button
            variant="primary"
            onClick={save}
            disabled={!dirty || saving}
            className="!text-[12px]"
          >
            {saving ? "Saving" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}
