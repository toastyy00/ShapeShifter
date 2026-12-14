"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "./icons";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Overlay({
  open,
  onClose,
  label,
  variant = "sheet",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  variant?: "sheet" | "dialog";
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    const focusables = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    const focusTimer = window.setTimeout(() => focusables()[0]?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const els = focusables();
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const isDialog = variant === "dialog";

  return createPortal(
    <div
      className={
        isDialog
          ? "fixed inset-0 z-50 flex items-center justify-center p-4"
          : "fixed inset-0 z-50 flex items-end justify-center tab:items-stretch tab:justify-end"
      }
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className="absolute inset-0 bg-bg/80" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className={
          isDialog
            ? "relative z-10 w-full max-w-[320px] border border-line bg-panel"
            : "relative z-10 flex max-h-[92dvh] w-full flex-col overflow-y-auto border border-line bg-panel tab:h-[100dvh] tab:max-h-[100dvh] tab:w-[420px] tab:border-y-0 tab:border-r-0"
        }
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel px-3 py-2">
      <span className="text-[10px] uppercase tracking-[0.14em] text-dim">{title}</span>
      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={onClose}
        className="inline-flex h-11 w-11 items-center justify-center border border-line text-dim hover:border-line2 hover:text-fg sm:h-8 sm:w-8"
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Overlay open={open} onClose={onCancel} label={title} variant="dialog">
      <div className="p-4">
        <div className="text-[13px] text-fg">{title}</div>
        <p className="mt-2 text-[12px] leading-relaxed text-muted">{message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center border border-line px-3 text-[11px] text-muted hover:border-line2 hover:text-fg sm:min-h-0 sm:py-1"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center border border-accent bg-accent px-3 text-[11px] text-bg hover:opacity-90 sm:min-h-0 sm:py-1"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
