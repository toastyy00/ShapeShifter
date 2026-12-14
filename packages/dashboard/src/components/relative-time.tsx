"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

function parseDate(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function relativeTimeLabel(iso: string, now = Date.now()): string {
  const date = parseDate(iso);
  if (!date) return "-";
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes} min ago`;
  }
  if (seconds < 86_400) {
    const hours = Math.floor(seconds / 3600);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  if (seconds < 7 * 86_400) {
    const days = Math.floor(seconds / 86_400);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function fullTimestamp(iso: string): string {
  const date = parseDate(iso);
  if (!date) return "Unknown";
  const value = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
  return `${value} WIB`;
}

export function RelativeTime({
  iso,
  mode = "hover",
  tone = "dim",
}: {
  iso: string;
  mode?: "hover" | "click";
  tone?: "dim" | "fg";
}) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0, above: false });
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => setMounted(true), []);

  function show() {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const above = window.innerHeight - rect.bottom < 48;
    const width = 260;
    setPos({
      left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8)),
      top: above ? rect.top - 6 : rect.bottom + 6,
      above,
    });
    setOpen(true);
  }

  function hide() {
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    const onPointerDown = (event: MouseEvent) => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = relativeTimeLabel(iso);
  const triggerClass = `whitespace-nowrap border-b border-dotted border-line2 text-[11px] outline-none hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg ${
    tone === "fg" ? "text-fg" : "text-dim"
  } ${mode === "click" ? "inline-flex min-h-11 items-center tab:min-h-0" : ""}`;

  return (
    <>
      {mode === "click" ? (
        <button
          ref={ref as React.RefObject<HTMLButtonElement>}
          type="button"
          onClick={() => (open ? hide() : show())}
          aria-expanded={open}
          aria-describedby={open ? id : undefined}
          className={`cursor-pointer ${triggerClass}`}
        >
          {label}
        </button>
      ) : (
        <span
          ref={ref}
          tabIndex={0}
          onMouseEnter={show}
          onMouseLeave={hide}
          onFocus={show}
          onBlur={hide}
          aria-describedby={open ? id : undefined}
          className={`cursor-default ${triggerClass}`}
        >
          {label}
        </span>
      )}
      {mounted && open
        ? createPortal(
            <div
              id={id}
              role="tooltip"
              style={{ left: pos.left, top: pos.top }}
              className={
                pos.above
                  ? "pointer-events-none fixed z-[70] w-max max-w-[260px] -translate-y-full border border-line bg-panel px-2 py-1 text-[11px] leading-snug text-muted"
                  : "pointer-events-none fixed z-[70] w-max max-w-[260px] border border-line bg-panel px-2 py-1 text-[11px] leading-snug text-muted"
              }
            >
              {fullTimestamp(iso)}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
