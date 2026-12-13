"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, X } from "./icons";
import { Overlay } from "./overlay";
import { useIsMobile } from "../lib/use-media";
import { cx } from "./ui";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

export function Menu({ items, label = "More actions" }: { items: MenuItem[]; label?: string }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open || isMobile) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 176;
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      setPos({ top: rect.bottom + 4, left });
    }
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, isMobile]);

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        setOpen((v) => !v);
      }}
      className="inline-flex h-11 w-11 items-center justify-center border border-line text-dim hover:border-line2 hover:text-fg tab:h-8 tab:w-8"
    >
      <MoreHorizontal size={16} />
    </button>
  );

  const rows = (rowClass: string) => (
    <div className="flex flex-col">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={(event) => {
            event.stopPropagation();
            setOpen(false);
            item.onClick();
          }}
          className={cx(
            "flex items-center justify-start gap-2 border-b border-line px-3 text-left text-[11px] uppercase tracking-[0.08em] last:border-b-0",
            rowClass,
            item.danger ? "text-fg hover:bg-panel2" : "text-muted hover:bg-panel2 hover:text-fg",
          )}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );

  if (isMobile) {
    return (
      <>
        {trigger}
        <Overlay open={open} onClose={() => setOpen(false)} label={label}>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-[10px] uppercase tracking-[0.14em] text-dim">{label}</span>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="inline-flex h-11 w-11 items-center justify-center border border-line text-dim hover:text-fg"
            >
              <X size={16} />
            </button>
          </div>
          {rows("h-14")}
        </Overlay>
      </>
    );
  }

  return (
    <div className="relative">
      {trigger}
      {open && pos && mounted
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ position: "fixed", top: pos.top, left: pos.left, width: 176 }}
              className="z-50 border border-line bg-panel py-1"
            >
              {rows("h-10")}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
