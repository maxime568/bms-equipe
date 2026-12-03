"use client";

import { useState } from "react";
import { endContract } from "@/app/actions";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

const REASONS = ["Démission", "Fin de période d'essai", "Fin de contrat ou de stage", "Rupture d'un commun accord", "Licenciement", "Autre"];

/** Mettre fin au contrat d'un salarié : date, motif, et qui reprend son équipe. */
export function EndContract({ id, name, reports, people, managerId, endDate }: { id: string; name: string; reports: number; people: { id: string; name: string }[]; managerId: string | null; endDate: string }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  const first = name.split(" ")[0];
  return (
    <>
      <button type="button" className="btn-secondary !text-rose-700" onClick={() => setOpen(true)}>
        {endDate ? "Modifier la fin de contrat" : "Mettre fin au contrat"}
      </button>
      {open && (
        <Modal title={`Mettre fin au contrat de ${name}`} subtitle="Tu pourras toujours annuler ou changer la date ensuite." onClose={() => setOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(() => endContract(data), (ok) => ok && setOpen(false));
            }}
          >
            <input type="hidden" name="id" value={id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Dernier jour du contrat</label>
                <input name="endDate" type="date" defaultValue={endDate} className="input" required />
              </div>
              <div>
                <label className="label">Motif</label>
                <select name="endReason" className="input" required defaultValue="">
                  <option value="" disabled>
                    Choisir
                  </option>
                  {REASONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label">Précisions (facultatif, lues par la RH seulement)</label>
              <textarea name="endNote" className="input min-h-20" maxLength={1000} />
            </div>
            <div>
              <label className="label">{reports > 0 ? `Qui reprend son équipe (${reports} personne${reports > 1 ? "s" : ""}) et ses validations en attente ?` : "Qui reprend ses validations en attente ?"}</label>
              <select name="heirId" className="input" defaultValue={managerId ?? ""}>
                <option value="">Ne rien réaffecter pour l'instant</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[12px] text-muted">Le changement de manager se fait tout de suite, pas à la date de fin.</p>
            </div>
            <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
              {first} ne remarque rien jusqu'à son dernier jour. Le lendemain, son accès à BMS Team se ferme tout seul. Ses droits à congés de l'année passent au prorata.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                Annuler
              </button>
              <button className="btn-primary" disabled={pending}>
                {pending ? "Un instant…" : "Enregistrer la fin de contrat"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
