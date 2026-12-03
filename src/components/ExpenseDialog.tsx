"use client";

import { useState } from "react";
import { createExpense, payExpenses } from "@/app/actions";
import { CATEGORIES, CURRENCIES } from "@/lib/expenses";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

/** Bouton « Nouvelle note de frais » et sa fenêtre : montant, jour, catégorie, description, justificatif. */
export function ExpenseDialog({ today, approver }: { today: string; approver: string | null }) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const { pending, run } = useAction();
  const close = () => {
    setOpen(false);
    setFileName("");
  };
  return (
    <>
      <button type="button" className="btn-accent" onClick={() => setOpen(true)}>
        + Nouvelle note de frais
      </button>
      {open && (
        <Modal title="Nouvelle note de frais" subtitle={approver ? `Elle part chez ${approver} pour validation, puis à la Finance.` : "Elle part directement à la Finance."} onClose={close}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(() => createExpense(data), (ok) => ok && close());
            }}
          >
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <div>
                <label className="label" htmlFor="expense-amount">
                  Montant payé
                </label>
                <input id="expense-amount" name="amount" className="input" inputMode="decimal" placeholder="1250,50" required autoFocus />
              </div>
              <div>
                <label className="label" htmlFor="expense-currency">
                  Devise
                </label>
                <select id="expense-currency" name="currency" className="input" defaultValue="MUR">
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="expense-date">
                  Jour de la dépense
                </label>
                <input id="expense-date" name="date" type="date" className="input" defaultValue={today} max={today} required />
              </div>
              <div>
                <label className="label" htmlFor="expense-category">
                  Catégorie
                </label>
                <select id="expense-category" name="category" className="input" defaultValue="" required>
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="expense-description">
                C'était pour quoi ?
              </label>
              <input id="expense-description" name="description" className="input" maxLength={300} placeholder="Taxi aéroport, déjeuner fournisseur…" required />
            </div>
            <div>
              <span className="label">Justificatif</span>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-line bg-page px-4 py-4 text-sm transition-colors hover:border-brand">
                <span className="text-2xl" aria-hidden="true">
                  🧾
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{fileName || "Photo du ticket ou facture"}</b>
                  <span className="text-[13px] text-muted">PDF, JPG ou PNG · 8 Mo au plus</span>
                </span>
                <input name="file" type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={close}>
                Annuler
              </button>
              <button className="btn-primary" disabled={pending}>
                {pending ? "Envoi…" : "Envoyer la note"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Bouton de la Finance : marque une ou plusieurs notes comme remboursées. */
export function PayButton({ ids, label, confirm, className = "btn-primary btn-sm" }: { ids: string[]; label: string; confirm?: string; className?: string }) {
  const { pending, run } = useAction();
  return (
    <button type="button" className={className} disabled={pending} onClick={() => (!confirm || window.confirm(confirm)) && run(() => payExpenses(ids))}>
      {pending ? "…" : label}
    </button>
  );
}
