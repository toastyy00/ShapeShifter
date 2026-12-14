"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useOverview } from "../lib/dashboard-store";
import { useFreshnessStatus } from "../lib/freshness";
import { weightedActivePnl } from "../lib/portfolio";
import { pct } from "../lib/format";

const DEFAULT_TITLE = "ShapeShifter — Meteora DLMM Bid-Ask Flipper";
const ROUTES = new Set(["/", "/positions", "/wallets", "/settings"]);

export function DocumentTitle() {
  const pathname = usePathname();
  const { overview } = useOverview();
  const freshness = useFreshnessStatus();
  const last = useRef({ title: "", at: 0 });

  let title = DEFAULT_TITLE;
  if (ROUTES.has(pathname)) {
    const prefixes: string[] = [];
    if (overview?.config.emergencyStop) prefixes.push("[STOPPED]");
    if (freshness === "stale" || freshness === "disconnected") prefixes.push("[STALE]");
    if (overview?.config.dryRun) prefixes.push("[DRY-RUN]");
    const pnl = overview ? weightedActivePnl(overview.positions) : null;
    const base = `Shapeshifter${pnl !== null ? ` ${pct(pnl)}` : ""}`;
    title = `${prefixes.length > 0 ? `${prefixes.join(" ")} ` : ""}${base}`;
  }

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (title === last.current.title) return;
    const apply = () => {
      if (document.title !== title) document.title = title;
      last.current = { title, at: Date.now() };
    };
    const wait = Math.max(0, 1000 - (Date.now() - last.current.at));
    if (wait === 0) {
      apply();
      return;
    }
    const timer = window.setTimeout(apply, wait);
    return () => window.clearTimeout(timer);
  }, [title]);

  useEffect(() => () => {
    if (typeof document !== "undefined") document.title = DEFAULT_TITLE;
  }, []);

  return null;
}
