"use client";

import { useRef } from "react";
import type { Result } from "@/app/actions";
import { useAction } from "./useAction";

/** Formulaire relié à une action serveur : message de résultat, bouton en attente, remise à zéro si demandé. */
export function ActionForm({ action, children, submit, pendingLabel = "Un instant…", className = "", reset = false, buttonClass = "btn-primary" }: { action: (form: FormData) => Promise<Result>; children: React.ReactNode; submit: string; pendingLabel?: string; className?: string; reset?: boolean; buttonClass?: string }) {
  const { pending, run } = useAction();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(() => action(data), (ok) => ok && reset && ref.current?.reset());
      }}
    >
      {children}
      <button className={buttonClass} disabled={pending}>
        {pending ? pendingLabel : submit}
      </button>
    </form>
  );
}

/** Bouton qui lance une action après, si besoin, une confirmation. */
export function ActionButton({ action, label, confirm, className = "btn-secondary btn-sm" }: { action: () => Promise<Result>; label: string; confirm?: string; className?: string }) {
  const { pending, run } = useAction();
  return (
    <button type="button" className={className} disabled={pending} onClick={() => (!confirm || window.confirm(confirm)) && run(action)}>
      {pending ? "…" : label}
    </button>
  );
}
