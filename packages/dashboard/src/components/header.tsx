"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { compact } from "../lib/format";
import { useOverview } from "../lib/dashboard-store";
import { Grid, Layers, Sliders, Wallet } from "./icons";
import { cx } from "./ui";
import { FreshnessIndicator } from "./freshness";

const items = [
  { href: "/", label: "Overview", Icon: Grid },
  { href: "/positions", label: "Positions", Icon: Layers },
  { href: "/wallets", label: "Wallets", Icon: Wallet },
  { href: "/settings", label: "Settings", Icon: Sliders },
];

export function Header() {
  const pathname = usePathname();
  const { overview } = useOverview();

  const cluster = overview?.config.cluster ?? "-";
  const sol = overview ? compact(overview.totals.totalSol) : "-";
  const clusterLabel = cluster === "mainnet-beta" ? "mainnet" : cluster;

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur desk:hidden">
      <div className="relative mx-auto flex max-w-[1200px] items-center gap-4 px-4 py-3 tab:px-5 wide:max-w-none">
        <Link
          href="/"
          className="flex items-baseline gap-1.5 whitespace-nowrap wide:absolute wide:left-5 wide:top-1/2 wide:-translate-y-1/2"
        >
          <span className="text-[13px] font-bold tracking-[0.06em] text-fg">SHAPESHIFTER</span>
          <span className="hidden text-[10px] text-dim lg:inline">Meteora DLMM Bid-Ask Flipper</span>
        </Link>

        <nav className="hidden items-center gap-1 tab:flex wide:mx-auto wide:w-full wide:max-w-[1200px] wide:px-5">
          {items.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cx(
                "inline-flex h-8 items-center gap-1.5 border px-3 text-[11px] uppercase tracking-[0.08em] transition-colors",
                isActive(href)
                  ? "border-accent bg-accent text-bg"
                  : "border-transparent text-muted hover:text-fg",
              )}
            >
              <Icon size={16} />
              {label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2.5 wide:absolute wide:right-5 wide:top-1/2 wide:ml-0 wide:-translate-y-1/2">
          <span className="hidden whitespace-nowrap text-[11px] text-muted tab:inline">
            <b className="font-normal text-fg">{clusterLabel}</b>
          </span>
          <span className="hidden whitespace-nowrap text-[11px] text-muted tab:inline">
            <b className="font-normal text-fg">{sol} SOL</b>
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-1.5 text-[11px] text-muted tab:hidden">
        <span className="shrink-0">{clusterLabel}</span>
        <div className="flex min-w-0 items-center gap-2">
          <span className="whitespace-nowrap text-fg">{sol} SOL</span>
          <FreshnessIndicator className="min-w-0" />
        </div>
      </div>
    </header>
  );
}
