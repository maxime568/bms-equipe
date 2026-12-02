"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Fenêtre : feuille qui monte du bas sur téléphone, carte centrée sur ordinateur. Échap ou clic à côté pour fermer. */
export function Modal({ title, subtitle, children, onClose, wide = false }: { title: string; subtitle?: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  // Rendue à la racine de la page : un bloc animé au-dessus ne doit pas la déplacer.
  return createPortal(
    <div className="overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/45 backdrop-blur-[2px] md:items-center md:p-6" onMouseDown={onClose}>
      <div className={`dialog max-h-[94dvh] w-full overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-2xl md:rounded-[28px] md:p-7 ${wide ? "md:max-w-3xl" : "md:max-w-lg"}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line md:hidden" />
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[26px] leading-tight">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg text-ink transition-transform hover:rotate-90" aria-label="Fermer">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
