import writeXlsxFile from "write-excel-file/node";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";
import { EXPENSE_STATUS, isFinance } from "@/lib/expenses";
import { today, utc } from "@/lib/rules";

type Cell = { value: string | number | Date | null; fontWeight?: "bold"; format?: string; type?: typeof Date | typeof Number | typeof String };
const date = (d: Date | null): Cell => (d ? { value: d, type: Date, format: "dd/mm/yyyy" } : { value: null });

/** Export Excel des notes de frais d'une année, pour la Finance. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !isFinance(user)) return new Response("Non autorisé", { status: 403 });
  const param = new URL(request.url).searchParams.get("annee") ?? "";
  const year = /^\d{4}$/.test(param) ? Number(param) : today().getUTCFullYear();
  const expenses = await db.expense.findMany({
    where: { date: { gte: utc(year, 0, 1), lte: utc(year, 11, 31) }, status: { not: "ANNULEE" } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: { date: true, amount: true, currency: true, category: true, description: true, status: true, decidedAt: true, paidAt: true, filename: true, user: { select: { name: true, email: true, team: { select: { name: true } } } }, decidedBy: { select: { name: true } }, paidBy: { select: { name: true } } },
  });
  const rows: Cell[][] = [
    ["Salarié", "E-mail", "Équipe", "Date de la dépense", "Catégorie", "Description", "Montant", "Devise", "Statut", "Validée par", "Validée le", "Remboursée par", "Remboursée le", "Justificatif"].map((value) => ({ value, fontWeight: "bold" })),
    ...expenses.map((e) => [
      { value: e.user.name }, { value: e.user.email }, { value: e.user.team?.name ?? "" }, date(e.date), { value: e.category }, { value: e.description },
      { value: Number(e.amount), type: Number, format: "#,##0.00" }, { value: e.currency }, { value: EXPENSE_STATUS[e.status].label },
      { value: e.decidedBy?.name ?? "" }, date(e.decidedAt), { value: e.paidBy?.name ?? "" }, date(e.paidAt), { value: e.filename },
    ] as Cell[]),
  ];
  const buffer = await writeXlsxFile([rows] as never, {
    sheets: [`Notes de frais ${year}`],
    columns: [[26, 30, 16, 16, 22, 40, 14, 8, 22, 22, 14, 22, 14, 30].map((width) => ({ width }))],
    stickyRowsCount: 1,
    buffer: true,
  } as never);
  await audit(user.email, "Export Excel des notes de frais", String(year));
  return new Response(new Uint8Array(buffer as unknown as Buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="BMS-Team-notes-de-frais-${year}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
