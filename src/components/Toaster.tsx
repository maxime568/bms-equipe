"use client";

import { useSyncExternalStore } from "react";

type Toast = { id: number; text: string; kind: "ok" | "error" };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Petit message en bas de l'écran, qui disparaît seul. */
export function toast(text: string, kind: Toast["kind"] = "ok") {
  const id = nextId++;
  toasts = [...toasts, { id, text, kind }];
  emit();
  window.setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, kind === "error" ? 6000 : 3600);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const EMPTY: Toast[] = [];

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => EMPTY);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex flex-col items-center gap-2 px-4 md:bottom-8" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl ${t.kind === "ok" ? "bg-ink text-white" : "bg-rose-600 text-white"}`}>
          {t.kind === "ok" ? (
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="10" cy="10" r="10" fill="#0fa89b" />
              <path d="M5.5 10.5l3 3 6-7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="24" style={{ animation: "tick .5s .15s both" }} />
            </svg>
          ) : (
            <span aria-hidden="true">!</span>
          )}
          {t.text}
        </div>
      ))}
    </div>
  );
}
