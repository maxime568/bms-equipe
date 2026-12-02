import writeXlsxFile from "write-excel-file/node";
import { getCurrentUser, isHR } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";
import { hrRows } from "@/lib/hr";
import { today, utc } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

type Cell = { value: string | number | Date | null; fontWeight?: "bold"; format?: string; type?: typeof Date | typeof Number | typeof String };
const head = (labels: string[]): Cell[] => labels.map((value) => ({ value, fontWeight: "bold" }));
const date = (d: Date | null): Cell => (d ? { value: d, type: Date, format: "dd/mm/yyyy" } : { value: null });
const PART = { JOURNEE: "", MATIN: "Matin", APRES_MIDI: "Après-midi" };
const STATUS = { APPROUVEE: "Validé", EN_ATTENTE: "En attente", REFUSEE: "Refusé", ANNULEE: "Annulé" };

/** Export Excel pour la RH : soldes, absences de l'année et banque maladie. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !isHR(user)) return new Response("Non autorisé", { status: 403 });
  const param = new URL(request.url).searchParams.get("annee") ?? "";
  const year = /^\d{4}$/.test(param) ? Number(param) : today().getUTCFullYear();
  const ctx = await loadContext();
  const [rows, absences] = await Promise.all([
    hrRows(year, ctx.rules),
    db.leaveRequest.findMany({ where: { startDate: { lte: utc(year, 11, 31) }, endDate: { gte: utc(year, 0, 1) } }, include: { user: { include: { team: true } }, type: true, decidedBy: { select: { name: true } } }, orderBy: [{ startDate: "asc" }] }),
  ]);

  const balances: Cell[][] = [
    head(["Salarié", "E-mail", "Équipe", "Manager", "Entrée", "Sortie", "Droit", "Report", "Ajustements", "Pris", "En attente", "Disponible", "Reporté sur l'année suivante", "Au-delà du plafond", "Sort du surplus", "Télétravail pris", "Télétravail restant"]),
    ...rows.map((r) => {
      const s = r.summary;
      return [
        { value: r.name }, { value: r.email }, { value: r.team }, { value: r.manager }, date(r.startDate), date(r.endDate),
        { value: s.unlimited ? "Illimité" : s.leave.entitlement }, { value: s.leave.carried }, { value: s.leave.credits }, { value: s.leave.taken }, { value: s.leave.pending },
        { value: s.unlimited ? "Illimité" : s.leave.available }, { value: r.carry }, { value: r.surplus },
        { value: r.surplus > 0 ? (r.wraCovered ? "À payer (Workers' Rights Act)" : "Perdu") : "" },
        { value: s.remote.taken + s.remote.pending }, { value: s.unlimited ? "Illimité" : s.remote.left },
      ] as Cell[];
    }),
  ];
  const list: Cell[][] = [
    head(["Salarié", "Équipe", "Type", "Début", "Fin", "Demi-journée", "Jours", "Statut", "Décidé par", "Commentaire"]),
    ...absences.map((a) => [{ value: a.user.name }, { value: a.user.team?.name ?? "" }, { value: a.type.name }, date(a.startDate), date(a.endDate), { value: PART[a.part] }, { value: Number(a.days) }, { value: STATUS[a.status] }, { value: a.decidedBy?.name ?? "" }, { value: a.comment }] as Cell[]),
  ];
  const sick: Cell[][] = [
    head(["Salarié", "Équipe", "Entrée", "Acquis depuis l'entrée", "Pris", "En banque"]),
    ...rows.filter((r) => !r.summary.unlimited).map((r) => [{ value: r.name }, { value: r.team }, date(r.startDate), { value: r.summary.sick.accrued }, { value: r.summary.sick.taken }, { value: r.summary.sick.left }] as Cell[]),
  ];
  const widths = (n: number, first = 26) => Array.from({ length: n }, (_, i) => ({ width: i === 0 ? first : i === 1 ? 30 : 16 }));

  const buffer = await writeXlsxFile([balances, list, sick] as never, {
    sheets: [`Soldes ${year}`, `Absences ${year}`, "Banque maladie"],
    columns: [widths(17), widths(10), widths(6)],
    stickyRowsCount: 1,
    buffer: true,
  } as never);
  await audit(user.email, "Export Excel RH", String(year));
  return new Response(new Uint8Array(buffer as unknown as Buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="BMS-Team-conges-${year}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
