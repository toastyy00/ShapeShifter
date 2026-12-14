"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Grid, Layers, Sliders, Wallet } from "./icons";
import { cx } from "./ui";

const tabs = [
  { href: "/", label: "Overview", Icon: Grid },
  { href: "/positions", label: "Positions", Icon: Layers },
  { href: "/wallets", label: "Wallets", Icon: Wallet },
  { href: "/settings", label: "Settings", Icon: Sliders },
];

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-safe tab:hidden"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-4">
        {tabs.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[10px] uppercase tracking-[0.06em] transition-colors",
                active ? "bg-accent text-bg" : "text-dim hover:text-fg",
              )}
            >
              <Icon size={20} />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
