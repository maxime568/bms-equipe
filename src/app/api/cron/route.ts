import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { notify } from "@/lib/email";
import { formatRange } from "@/lib/rules";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * Tâche planifiée quotidienne : relance les managers dont une demande attend depuis trop longtemps.
 * Inactive tant que le réglage « Relance du manager » vaut 0. Protégée par un secret partagé.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return Response.json({ ok: false }, { status: 401 });
  const days = Number((await getSettings()).reminderDays) || 0;
  if (days <= 0) return Response.json({ ok: true, relances: 0 });
  const limit = new Date(Date.now() - days * 86_400_000);
  const waiting = await db.leaveRequest.findMany({ where: { status: "EN_ATTENTE", createdAt: { lte: limit }, OR: [{ remindedAt: null }, { remindedAt: { lte: limit } }] }, include: { user: true, approver: true, type: true } });
  for (const r of waiting) {
    await notify(r.approver?.email, `Rappel : la demande de ${r.user.name} attend ta réponse`, [`${r.user.name} attend une réponse : ${r.type.name}, ${formatRange(r.startDate, r.endDate, r.part)}.`], "/validations");
    await db.leaveRequest.update({ where: { id: r.id }, data: { remindedAt: new Date() } });
  }
  return Response.json({ ok: true, relances: waiting.length });
}
