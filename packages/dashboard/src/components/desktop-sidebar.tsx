"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Grid, Layers, Sliders, Wallet } from "./icons";
import { cx } from "./ui";

const items = [
  { href: "/", label: "Overview", Icon: Grid },
  { href: "/positions", label: "Positions", Icon: Layers },
  { href: "/wallets", label: "Wallets", Icon: Wallet },
  { href: "/settings", label: "Settings", Icon: Sliders },
];

export function DesktopSidebar() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <aside className="hidden desk:sticky desk:top-0 desk:flex desk:h-[100dvh] desk:w-[260px] desk:flex-col desk:overflow-y-auto desk:border-r desk:border-line desk:bg-bg desk:px-5 desk:py-6">
      <Link href="/" className="block min-w-0">
        <div className="truncate text-[15px] font-bold tracking-[0.05em] text-fg">
          SHAPESHIFTER
        </div>
        <div className="mt-1 text-[11px] leading-snug text-dim">
          Meteora DLMM Bid-Ask Flipper
        </div>
      </Link>

      <div className="mb-3 mt-8 text-[11px] uppercase tracking-[0.14em] text-dim">Menu</div>
      <nav aria-label="Primary" className="flex flex-col gap-2">
        {items.map(({ href, label, Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex h-10 items-center gap-2.5 border px-3 text-[13px] uppercase tracking-[0.08em] transition-colors",
                active
                  ? "border-accent bg-accent text-bg"
                  : "border-transparent text-muted hover:border-line2 hover:text-fg",
              )}
            >
              <Icon size={18} />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
