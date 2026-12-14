"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "./icons";
import { compact, short } from "../lib/format";
import { useOverview } from "../lib/dashboard-store";
import { FreshnessBanner, FreshnessIndicator } from "./freshness";

export function cx(...parts: Array<string | false | undefined | null>): string {
  return parts.filter(Boolean).join(" ");
}

export const inputClass =
  "w-full border border-line bg-bg px-2.5 py-2 text-base text-fg outline-none placeholder:text-faint focus:border-line2 tab:py-1.5 tab:text-[13px]";

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("border border-line bg-panel", className)}>{children}</div>;
}

export function CardHeader({
  title,
  left,
  right,
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-1">
        {left}
        <span className="text-[10px] uppercase tracking-[0.14em] text-dim">{title}</span>
      </div>
      {right}
    </div>
  );
}

export function PageHeader({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-baseline gap-2 text-[20px] font-medium tracking-tight text-fg">
          {title}
          {sub ? <small className="text-[12px] font-normal text-dim">{sub}</small> : null}
        </h1>
        {right}
        <PageStatus />
      </div>
      <div className="mt-2 hidden desk:block">
        <FreshnessBanner />
      </div>
    </div>
  );
}

function PageStatus() {
  const { overview } = useOverview();
  const cluster = overview?.config.cluster ?? "-";
  const clusterLabel = cluster === "mainnet-beta" ? "mainnet" : cluster;
  const sol = overview ? compact(overview.totals.totalSol) : "-";

  return (
    <div className="hidden shrink-0 items-center gap-3 desk:flex">
      <div className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-line px-2.5 text-[11px]">
        <span className="text-muted">{clusterLabel}</span>
        <span className="text-fg">{sol} SOL</span>
      </div>
      <FreshnessIndicator />
    </div>
  );
}

type Size = "sm" | "md";

function sizeClass(size: Size): string {
  return size === "md" ? "tab:h-9" : "tab:h-8";
}

export function Button({
  children,
  onClick,
  variant = "default",
  size = "sm",
  disabled,
  className,
  title,
  active,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "danger" | "ghost";
  size?: Size;
  disabled?: boolean;
  className?: string;
  title?: string;
  active?: boolean;
}) {
  const styles: Record<string, string> = {
    default: "border-line text-muted hover:border-line2 hover:text-fg",
    primary: "border-accent bg-accent text-bg hover:opacity-90",
    danger: "border-line text-dim hover:border-fg hover:text-fg",
    ghost: "border-transparent text-dim hover:text-fg",
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-1.5 border px-3 text-[11px] uppercase leading-none tracking-[0.08em] transition-colors tab:min-h-0",
        sizeClass(size),
        active ? "border-accent bg-accent text-bg" : styles[variant],
        disabled && "border-line bg-transparent text-dim opacity-40",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function IconButton({
  children,
  onClick,
  label,
  title,
  disabled,
  active,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  label: string;
  title?: string;
  disabled?: boolean;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex h-11 w-11 items-center justify-center border transition-colors disabled:cursor-not-allowed disabled:opacity-40 tab:h-8 tab:w-8",
        active ? "border-accent bg-accent text-bg" : "border-line text-dim hover:border-line2 hover:text-fg",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function CopyButton({ value, label = "Copy address" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={copied ? "Copied" : label}
      onClick={async (event) => {
        event.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        } catch {
          /* clipboard unavailable */
        }
      }}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-dim hover:text-fg tab:h-6 tab:w-6"
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}

export function AddrButton({
  address,
  head = 4,
  tail = 4,
  label = "Copy address",
}: {
  address: string;
  head?: number;
  tail?: number;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async (event) => {
        event.stopPropagation();
        try {
          await navigator.clipboard.writeText(address);
        } catch {
          /* clipboard unavailable */
        }
      }}
      className="inline-flex min-h-11 min-w-0 items-center gap-1 text-[12px] text-dim hover:text-fg tab:min-h-0"
    >
      <span className="truncate">{short(address, head, tail)}</span>
      <Copy size={12} />
    </button>
  );
}

export function Toggle({
  label,
  on,
  onClick,
  disabled,
  title,
  icon,
  className,
}: {
  label: ReactNode;
  on: boolean;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-1.5 border px-2.5 text-[11px] uppercase leading-none tracking-[0.06em] transition-colors tab:h-9 tab:min-h-0",
        on ? "border-accent bg-accent text-bg" : "border-line text-dim hover:border-line2 hover:text-fg",
        disabled && "cursor-not-allowed opacity-40",
        className,
      )}
    >
      {icon}
      <span
        className={cx("inline-block h-2 w-2", on ? "bg-bg" : "border border-current")}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function Badge({
  children,
  square,
}: {
  children: ReactNode;
  square?: "filled" | "outline";
}) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-line px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-muted">
      {square ? (
        <span
          className={cx("inline-block h-2 w-2", square === "filled" ? "bg-current" : "border border-current")}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="border border-dashed border-line px-4 py-8 text-center text-[11px] text-dim">
      {children}
    </div>
  );
}
