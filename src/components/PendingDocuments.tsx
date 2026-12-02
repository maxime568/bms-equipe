"use client";

import { deleteDocument, moveDocument, publishDocuments } from "@/app/actions";
import { useAction } from "./useAction";

type Doc = { id: string; kind: string; label: string; userId: string; owner: string };

/**
 * Documents déposés en lot, pas encore visibles par les salariés.
 * La RH ouvre chaque document, vérifie qu'il est chez la bonne personne, corrige si besoin, puis valide.
 */
export function PendingDocuments({ documents, people }: { documents: Doc[]; people: { id: string; name: string }[] }) {
  const { pending, run } = useAction();
  if (documents.length === 0) return null;
  return (
    <section className="card rise mt-6 p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h2">À vérifier · {documents.length}</h2>
          <p className="text-sm text-muted">Ces documents sont chiffrés et rangés, mais aucun salarié ne les voit encore. Ouvre-les, vérifie le nom, puis valide.</p>
        </div>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => window.confirm(`Rendre les ${documents.length} documents visibles par leurs salariés ? Fais-le seulement après les avoir contrôlés.`) && run(() => publishDocuments())}>
          Tout valider
        </button>
      </div>
      <ul className="divide-y divide-line">
        {documents.map((d) => (
          <li key={d.id} className="grid items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_230px_auto]">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold" title={d.label}>
                {d.label}
              </span>
              <span className="text-[12px] text-muted">{d.kind === "CONTRAT" ? "Contrat" : d.kind === "AVENANT" ? "Avenant" : "Document"}</span>
            </span>
            <select className="input !py-1.5 text-sm" value={d.userId} disabled={pending} onChange={(e) => run(() => moveDocument(d.id, e.target.value))} aria-label={`Salarié concerné par ${d.label}`}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="flex justify-end gap-1.5">
              <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
                Ouvrir
              </a>
              <button type="button" className="btn-primary btn-sm !bg-lagoon" disabled={pending} onClick={() => run(() => publishDocuments(d.id))}>
                ✓ C'est bien {d.owner.split(" ")[0]}
              </button>
              <button type="button" className="btn-danger btn-sm" disabled={pending} onClick={() => window.confirm("Supprimer ce document ?") && run(() => deleteDocument(d.id))}>
                Supprimer
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
