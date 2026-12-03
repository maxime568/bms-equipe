"use client";

import { useState } from "react";
import { decideCredit, decideExpense, decideRequest } from "@/app/actions";
import { useAction } from "./useAction";

/** Boutons Approuver / Refuser d'une demande. Le refus demande un mot d'explication. */
export function DecisionButtons({ id, kind }: { id: string; kind: "request" | "credit" | "expense" }) {
  const { pending, run } = useAction();
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<"ok" | "no" | null>(null);
  const decide = (approve: boolean) => run(() => (kind === "request" ? decideRequest(id, approve, note) : kind === "expense" ? decideExpense(id, approve, note) : decideCredit(id, approve)), (ok) => ok && setDone(approve ? "ok" : "no"));

  if (done) return <div className={`fade rounded-full px-4 py-2 text-sm font-bold ${done === "ok" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{done === "ok" ? "✓ Validé" : "Refusé"}</div>;
  if (refusing) {
    return (
      <div className="fade w-full space-y-2">
        <textarea className="input" rows={2} autoFocus placeholder="Explique en un mot pourquoi (il ou elle le lira)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setRefusing(false)}>
            Retour
          </button>
          <button type="button" className="btn-danger btn-sm" disabled={pending || !note.trim()} onClick={() => decide(false)}>
            {pending ? "…" : "Confirmer le refus"}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <button type="button" className="btn-secondary" disabled={pending} onClick={() => (kind === "credit" ? decide(false) : setRefusing(true))}>
        Refuser
      </button>
      <button type="button" className="btn-primary !bg-lagoon hover:!bg-emerald-700" disabled={pending} onClick={() => decide(true)}>
        {pending ? "…" : "✓ Approuver"}
      </button>
    </div>
  );
}
