import { cache } from "react";
import { db } from "./db";

export const MAX_PHOTO_SIZE = 3 * 1024 * 1024;
/** Page du site web d'où l'on reprend les portraits de l'équipe. */
export const TEAM_PAGE_URL = process.env.TEAM_PAGE_URL ?? "https://bms-inter.com/pages/meet-the-team";

/** Type d'image d'après les premiers octets du fichier : JPG, PNG ou WebP, rien d'autre. */
export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

/**
 * Adresse de la photo d'une personne, ou null si elle n'en a pas. Une seule lecture en base par page ;
 * l'adresse change à chaque nouvelle photo, ce qui permet au navigateur de la garder longtemps en mémoire.
 */
export const photoOf = cache(async () => {
  const rows = await db.photo.findMany({ where: { userId: { not: null } }, select: { userId: true, updatedAt: true } });
  const urls = new Map(rows.map((r) => [r.userId!, `/api/photos/${r.userId}?v=${r.updatedAt.getTime()}`]));
  return (userId: string) => urls.get(userId) ?? null;
});

export type SitePortrait = { name: string; job: string; team: string; url: string };

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();

/** Lit la page « Meet the team » : un portrait par personne, avec son prénom, son poste et son équipe. */
export function parseTeamPage(html: string): SitePortrait[] {
  const out: SitePortrait[] = [];
  for (const group of html.split(/<div class="tgroup"/).slice(1)) {
    const team = decode(/data-team="([^"]*)"/.exec(group)?.[1] ?? "");
    for (const m of group.matchAll(/<article[^>]*data-name="([^"]*)"[^>]*>\s*<img[^>]*src="([^"]+)"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/g)) {
      out.push({ name: decode(m[1]), url: decode(m[2]), job: decode(m[3]), team });
    }
  }
  return out;
}

export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type Candidate = { id: string; name: string; jobTitle: string; team: string };

/**
 * À qui appartient ce portrait ? Le site ne donne que le prénom : on s'aide de l'équipe puis du poste
 * pour départager. Renvoie null au moindre doute, la photo est alors associée à la main.
 */
export function matchPortrait(p: SitePortrait, people: Candidate[]): Candidate | null {
  const first = (c: Candidate) => plain(c.name).split(" ")[0] ?? "";
  const name = plain(p.name).split(" ")[0] ?? "";
  if (!name) return null;
  let found = people.filter((c) => first(c) === name);
  // Diminutif sur le site (« Ben » pour Benjamin) ou l'inverse.
  if (!found.length && name.length >= 3) found = people.filter((c) => first(c).startsWith(name) || (first(c).length >= 3 && name.startsWith(first(c))));
  // Prénom d'usage placé ailleurs dans le nom complet (deuxième prénom, nom composé).
  if (!found.length && name.length >= 4) found = people.filter((c) => plain(c.name).split(" ").slice(1).some((w) => w === name || (w.length >= 4 && (w.startsWith(name) || name.startsWith(w)))));
  if (found.length > 1) {
    const words = plain(p.team).split(" ").filter((w) => w.length >= 2);
    const sameTeam = found.filter((c) => plain(c.team).split(" ").some((w) => words.includes(w)));
    if (sameTeam.length) found = sameTeam;
  }
  if (found.length > 1) {
    const sameJob = found.filter((c) => plain(c.jobTitle).replace(/ general$/, "") === plain(p.job));
    if (sameJob.length) found = sameJob;
  }
  return found.length === 1 ? found[0] : null;
}
