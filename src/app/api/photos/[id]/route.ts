import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Photo de profil d'une personne, visible de tous les salariés connectés.
 * Avec « ?attente=1 », l'identifiant est celui d'une photo du site pas encore associée : réservé aux administrateurs.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Non autorisé", { status: 401 });
  const { id } = await params;
  const pending = new URL(req.url).searchParams.has("attente");
  if (pending && user.role !== "ADMIN") return new Response("Introuvable", { status: 404 });
  const photo = pending ? await db.photo.findFirst({ where: { id, userId: null } }) : await db.photo.findUnique({ where: { userId: id } });
  if (!photo) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mimeType,
      // L'adresse porte la date de la photo : elle peut rester en mémoire du navigateur.
      "Cache-Control": pending ? "private, no-store" : "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
