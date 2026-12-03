import { db } from "./db";

/** Numéro de la semaine en cours, du lundi au dimanche. */
export const weekOf = (day: Date) => Math.floor((Math.floor(day.getTime() / 86_400_000) + 3) / 7);

/** Nombre de noms proposés : le bon et quatre fausses pistes. */
const OPTIONS = 5;

/**
 * Le portrait mystère de la semaine : une personne qui a rempli ses faits insolites, et quatre autres noms pour brouiller les pistes.
 * Tiré une fois puis gardé en base, pour que la réponse reste la même toute la semaine et se relise la semaine suivante.
 */
export async function roundFor(week: number, people: { id: string; hasFacts: boolean }[]) {
  const existing = await db.guessRound.findUnique({ where: { week } });
  // Une manche ouverte avec moins de cinq noms (ancienne règle) est complétée, sans toucher aux paris déjà posés.
  if (existing && existing.options.length < OPTIONS && people.length >= OPTIONS) {
    const extra = people.filter((p) => !existing.options.includes(p.id)).sort(() => Math.random() - 0.5).slice(0, OPTIONS - existing.options.length);
    return db.guessRound.update({ where: { week }, data: { options: [...existing.options, ...extra.map((p) => p.id)].sort(() => Math.random() - 0.5) } });
  }
  if (existing) return existing;
  const previous = await db.guessRound.findMany({ orderBy: { week: "desc" }, take: 200, select: { starId: true } });
  const known = people.filter((p) => p.hasFacts);
  if (!known.length || people.length < OPTIONS) return null;
  // On commence par ceux qui ne sont jamais passés ; quand tout le monde est passé, on évite au moins la semaine d'avant.
  const fresh = known.filter((p) => !previous.some((r) => r.starId === p.id));
  const pool = fresh.length ? fresh : known.length > 1 ? known.filter((p) => p.id !== previous[0]?.starId) : known;
  const star = pool[Math.floor(Math.random() * pool.length)];
  const others = people.filter((p) => p.id !== star.id).sort(() => Math.random() - 0.5).slice(0, OPTIONS - 1);
  const options = [star, ...others].map((p) => p.id).sort(() => Math.random() - 0.5);
  try {
    return await db.guessRound.create({ data: { week, starId: star.id, options } });
  } catch {
    // Deux visites au même instant : la première a gagné.
    return db.guessRound.findUnique({ where: { week } });
  }
}
