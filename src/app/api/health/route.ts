import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Contrôle de santé pour l'hébergeur : l'application répond et la base est joignable. */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
