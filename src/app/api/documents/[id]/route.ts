import { getCurrentUser, isHR } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";
import { headerFilename } from "@/lib/files";

/**
 * Téléchargement d'un document. Le salarié voit les siens ; la RH voit tout.
 * Un manager ne voit ni les contrats ni les certificats médicaux de son équipe.
 * Chaque ouverture par la RH est notée dans le journal.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Non autorisé", { status: 401 });
  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  // Un document déposé en lot et pas encore vérifié par la RH n'est pas visible de son propriétaire supposé.
  if (!doc || (!isHR(user) && (doc.userId !== user.id || !doc.published))) return new Response("Introuvable", { status: 404 });
  if (doc.userId !== user.id) await audit(user.email, "Document consulté", `${doc.user.email} · ${doc.kind} · ${doc.filename}`);
  const inline = doc.mimeType === "application/pdf" || doc.mimeType.startsWith("image/");
  return new Response(decrypt(doc.data), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${headerFilename(doc.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
