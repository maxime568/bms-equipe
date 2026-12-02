import type { DocKind } from "@prisma/client";
import { deleteDocument } from "@/app/actions";
import { formatDate } from "@/lib/rules";
import { ActionButton } from "./ActionForm";

const KIND: Record<DocKind, { label: string; emoji: string }> = {
  CONTRAT: { label: "Contrat", emoji: "📄" },
  AVENANT: { label: "Avenant", emoji: "📝" },
  JUSTIFICATIF: { label: "Justificatif", emoji: "🩺" },
  AUTRE: { label: "Document", emoji: "📎" },
};

type Doc = { id: string; kind: DocKind; title: string; filename: string; size: number; createdAt: Date; published?: boolean };

export function DocumentList({ documents, canDelete = false }: { documents: Doc[]; canDelete?: boolean }) {
  if (!documents.length) return <p className="py-4 text-sm text-muted">Aucun document pour l'instant.</p>;
  return (
    <ul className="divide-y divide-line">
      {documents.map((d, i) => (
        <li key={d.id} className="rise flex flex-wrap items-center gap-3 py-3" style={{ "--i": i } as React.CSSProperties}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-xl" aria-hidden="true">
            {KIND[d.kind].emoji}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold">
              {d.title || d.filename}
              {d.published === false && <span className="badge-amber ml-2 align-middle">À vérifier · invisible pour le salarié</span>}
            </div>
            <div className="text-[13px] text-muted">
              {KIND[d.kind].label} · ajouté le {formatDate(d.createdAt)} · {Math.max(1, Math.round(d.size / 1024))} Ko
            </div>
          </div>
          <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
            Ouvrir
          </a>
          {canDelete && <ActionButton action={deleteDocument.bind(null, d.id)} label="Supprimer" confirm="Supprimer ce document ?" className="btn-danger btn-sm" />}
        </li>
      ))}
    </ul>
  );
}
