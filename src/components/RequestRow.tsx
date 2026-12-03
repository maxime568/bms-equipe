import type { DayPart, RequestStatus } from "@prisma/client";
import { cancelRequest } from "@/app/actions";
import { formatRange } from "@/lib/rules";
import { ActionButton } from "./ActionForm";
import { StatusBadge, TypeChip, fr } from "./ui";

type Row = {
  id: string;
  startDate: Date;
  endDate: Date;
  part: DayPart;
  days: unknown;
  status: RequestStatus;
  comment: string;
  decisionNote: string;
  type: { name: string; color: string };
  approver?: { name: string } | null;
  documents?: { id: string }[];
};

/** Une absence dans une liste, avec son statut et, si c'est encore possible, le bouton pour l'annuler. */
export function RequestRow({ request, canCancel, index = 0 }: { request: Row; canCancel: boolean; index?: number }) {
  return (
    <li className="rise flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3.5" style={{ "--i": index } as React.CSSProperties}>
      <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: request.type.color }} />
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold first-letter:uppercase">{formatRange(request.startDate, request.endDate, request.part)}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <TypeChip name={request.type.name} color={request.type.color} />
          <span>{fr(Number(request.days))} j</span>
          {request.status === "EN_ATTENTE" && request.approver && <span>· chez {request.approver.name}</span>}
          {request.documents?.length ? <span>· justificatif joint</span> : null}
        </div>
        {request.status === "REFUSEE" && request.decisionNote && <div className="mt-1 text-[13px] text-rose-700">« {request.decisionNote} »</div>}
      </div>
      <StatusBadge status={request.status} />
      {canCancel && <ActionButton action={cancelRequest.bind(null, request.id)} label="Annuler" confirm="Annuler cette absence ?" className="btn-secondary btn-sm" />}
    </li>
  );
}
