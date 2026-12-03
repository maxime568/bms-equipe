import { getCurrentUser, teamOf } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";
import { isFinance } from "@/lib/expenses";
import { headerFilename } from "@/lib/files";

/**
 * Justificatif d'une note de frais. Le voient : son auteur, le manager qui valide (ou un manager au-dessus),
 * et la Finance. La RH n'y a pas accès. Chaque ouverture par quelqu'un d'autre que l'auteur est notée au journal.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Non autorisé", { status: 401 });
  const { id } = await params;
  const expense = await db.expense.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  const allowed = expense && (expense.userId === user.id || isFinance(user) || expense.approverId === user.id || (await teamOf(user.id)).includes(expense.userId));
  if (!expense || !allowed) return new Response("Introuvable", { status: 404 });
  if (expense.userId !== user.id) await audit(user.email, "Justificatif de frais consulté", `${expense.user.email} · ${expense.filename}`);
  const inline = expense.mimeType === "application/pdf" || expense.mimeType.startsWith("image/");
  return new Response(decrypt(expense.data), {
    headers: {
      "Content-Type": expense.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${headerFilename(expense.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
