import Link from "next/link";
import { removeKudo, undoTotem } from "@/app/actions";
import { ActionButton } from "@/components/ActionForm";
import { KudoForm } from "@/components/KudoForm";
import { Mystery } from "@/components/Mystery";
import { TotemForm } from "@/components/TotemForm";
import { Avatar, BannerArt } from "@/components/ui";
import { isHR, requireUser } from "@/lib/auth";
import { FUN_FACTS, FUN_SELECT } from "@/lib/fun";
import { VALUES, valueOf } from "@/lib/kudos";
import { db } from "@/lib/db";
import { photoOf } from "@/lib/photos";
import { cleanTitle, today as currentDay, ymd } from "@/lib/rules";

const ago = (date: Date) => {
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  return days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : days < 7 ? `il y a ${days} jours` : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Indian/Mauritius" });
};

export default async function TeamLifePage() {
  const user = await requireUser();
  const photo = await photoOf();
  const now = currentDay();
  const [people, kudos, month] = await Promise.all([
    db.user.findMany({
      where: { active: true, OR: [{ endDate: null }, { endDate: { gte: now } }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, jobTitle: true, ...FUN_SELECT, team: { select: { name: true } } },
    }),
    db.kudo.findMany({ orderBy: { createdAt: "desc" }, take: 60, include: { from: { select: { id: true, name: true } }, to: { select: { id: true, name: true } } } }),
    db.kudo.count({ where: { createdAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } } }),
  ]);

  const hasFacts = (p: (typeof people)[number]) => FUN_FACTS.some((f) => p[f.key]);
  // Portrait de la semaine : une personne différente chaque semaine, parmi celles qui ont répondu dans leur profil.
  const known = people.filter(hasFacts).sort((a, b) => a.id.localeCompare(b.id));
  const star = known.length ? known[Math.floor(now.getTime() / (7 * 86_400_000)) % known.length] : null;
  const mine = people.find((p) => p.id === user.id);
  const answered = Boolean(mine && hasFacts(mine));
  // Anciens bravos sans valeur : ils gardent un libellé neutre.
  const kindOf = (key: string) => valueOf(key) ?? { label: "Bravo", color: "#ff9838" };

  // Totems : pour chaque valeur, les personnes de la dernière remise.
  const awards = await db.totem.findMany({ orderBy: { givenAt: "desc" }, take: 400, select: { value: true, givenAt: true, note: true, to: { select: { id: true, name: true } } } });
  const totems = VALUES.map((v) => {
    const rows = awards.filter((a) => a.value === v.key);
    const holders = rows.filter((a) => a.givenAt.getTime() === rows[0]?.givenAt.getTime());
    return { ...v, holders, since: rows[0]?.givenAt ?? null, note: rows[0]?.note ?? "", times: new Set(rows.map((a) => a.givenAt.getTime())).size };
  });
  const admin = user.role === "ADMIN";

  // L'inconnu mystère : un fait insolite du jour et quatre noms, dont le bon.
  const day = Math.floor(now.getTime() / 86_400_000);
  const clues = people.filter((p) => p.id !== user.id).flatMap((p) => FUN_FACTS.filter((f) => p[f.key]).map((f) => ({ name: p.name, clue: `${f.mine} : ${p[f.key]}` })));
  const riddle = clues.length ? clues[(day * 13) % clues.length] : null;
  const others = people.filter((p) => p.id !== user.id && p.name !== riddle?.name);
  const decoys = others.length >= 3 ? [0, 1, 2].map((i) => others[(day * 7 + i * Math.max(1, Math.floor(others.length / 3))) % others.length].name) : [];
  const options = riddle && new Set(decoys).size === 3 ? [...decoys, riddle.name].sort((a, b) => ((a.charCodeAt(1) + day) % 7) - ((b.charCodeAt(1) + day) % 7) || a.localeCompare(b)) : null;

  return (
    <>
      <header className="banner rise mb-6 px-6 py-7 md:px-9 md:py-8" data-mood="fete">
        <BannerArt mood="fete" />
        <div className="relative">
          <p className="mb-1 text-[12.5px] font-medium text-white/65">{month === 0 ? "Aucun bravo ce mois-ci : lance le mouvement" : `${month} bravo${month > 1 ? "s" : ""} ce mois-ci`}</p>
          <h1 className="h1 !text-white">Vie d'équipe</h1>
          <p className="mt-1.5 max-w-md text-sm text-white/75">Dis merci, salue un coup de main, fais connaissance avec tes collègues.</p>
        </div>
      </header>

      <section className="rise mb-6" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="h2">Les totems</h2>
          <p className="text-[13px] text-muted">Dix valeurs, dix totems. Ils sont remis au débrief à celles et ceux qui les incarnent.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {totems.map((t) => (
            <article key={t.key} className="card pop flex flex-col p-4" style={{ "--pop": `${t.color}2e` } as React.CSSProperties}>
              <div className="flex items-center gap-2">
                <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
                  <path d="M5 2h12v6a6 6 0 0 1-12 0z" fill={t.color} />
                  <path d="M5 4H2a3 3 0 0 0 3 4m12-4h3a3 3 0 0 1-3 4" fill="none" stroke={t.color} strokeWidth="1.6" />
                  <path d="M11 14v6m-5 4h10l-1.5-4h-7z" fill={t.color} stroke={t.color} strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
                <h3 className="text-[14px] leading-tight font-bold">{t.label}</h3>
              </div>
              <p className="mt-1.5 text-[12px] leading-snug text-muted">{t.hint}</p>
              <div className="mt-3 flex-1 border-t border-line pt-3">
                {t.holders.length ? (
                  <>
                    <ul className="space-y-1.5">
                      {t.holders.map((h) => (
                        <li key={h.to.id} className="flex items-center gap-2 text-[13px] font-semibold">
                          <Avatar name={h.to.name} size={24} photo={photo(h.to.id)} />
                          <span className="truncate">{h.to.name}</span>
                        </li>
                      ))}
                    </ul>
                    {t.note && <p className="mt-2 text-[12px] leading-snug text-muted">« {t.note} »</p>}
                    <p className="mt-2 text-[11.5px] text-muted">
                      Depuis {ago(t.since!)} · remis {t.times} fois
                    </p>
                    {admin && <ActionButton action={undoTotem.bind(null, t.key)} label="Annuler cette remise" confirm={`Annuler la dernière remise du totem ${t.label} ?`} className="mt-1 text-[11.5px] font-semibold text-muted hover:text-ink hover:underline" />}
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">Pas encore remis.</p>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="card rise p-5" style={{ "--i": 1 } as React.CSSProperties}>
            <h2 className="h2 mb-3">Dire bravo</h2>
            <KudoForm people={people.filter((p) => p.id !== user.id).map((p) => ({ id: p.id, name: p.name }))} />
          </section>

          {admin && (
            <section className="card rise p-5" style={{ "--i": 2 } as React.CSSProperties}>
              <h2 className="h2 mb-1">Remettre un totem</h2>
              <p className="mb-3 text-[13px] text-muted">Visible de toi et des autres administrateurs seulement.</p>
              <TotemForm people={people.map((p) => ({ id: p.id, name: p.name }))} />
            </section>
          )}

          {riddle && options && (
            <section className="card pop rise p-5" style={{ "--i": 2, "--pop": "#7c5cd633" } as React.CSSProperties}>
              <h2 className="eyebrow mb-3">L'inconnu mystère</h2>
              <Mystery day={ymd(now)} clue={riddle.clue} options={options} answer={riddle.name} />
            </section>
          )}

          <section className="card pop rise p-5" style={{ "--i": 2, "--pop": "#ff983855" } as React.CSSProperties}>
            <h2 className="eyebrow mb-3">Portrait de la semaine</h2>
            {star ? (
              <>
                <div className="flex items-center gap-3">
                  <Avatar name={star.name} size={52} photo={photo(star.id)} />
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-bold">{star.name}</div>
                    <div className="truncate text-[12.5px] text-muted">{[cleanTitle(star.jobTitle), star.team?.name].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
                <dl className="mt-4 space-y-2.5 text-[13.5px]">
                  {FUN_FACTS.map((f) => [f.theirs, star[f.key]])
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-[12px] text-muted">{label}</dt>
                        <dd className="font-semibold">{value}</dd>
                      </div>
                    ))}
                </dl>
              </>
            ) : (
              <p className="text-sm text-muted">Personne n'a encore répondu. Sois le premier portrait.</p>
            )}
            {!answered && (
              <Link href="/profil" className="mt-4 block text-[13px] font-semibold text-brand hover:underline">
                Raconter quelques faits insolites dans mon profil
              </Link>
            )}
          </section>
        </div>

        <section className="rise" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="h2 mb-3">Le mur</h2>
          {kudos.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-line px-6 py-12 text-center text-sm text-muted">Le mur est vide. Le premier bravo, c'est toi qui l'écris ?</div>
          ) : (
            <div className="columns-1 gap-4 sm:columns-2 2xl:columns-3">
              {kudos.map((k) => {
                const kind = kindOf(k.kind);
                return (
                  <article key={k.id} className="card mb-4 break-inside-avoid p-4" style={{ borderTop: `3px solid ${kind.color}` }}>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={k.to.name} size={36} photo={photo(k.to.id)} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-bold">{k.to.name}</div>
                        <div className="text-[12px] font-semibold" style={{ color: kind.color }}>
                          {kind.label}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed">« {k.message} »</p>
                    <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-muted">
                      <span>
                        {k.from.name}, {ago(k.createdAt)}
                      </span>
                      {(k.from.id === user.id || isHR(user)) && <ActionButton action={removeKudo.bind(null, k.id)} label="Retirer" confirm="Retirer ce message du mur ?" className="font-semibold text-muted hover:text-ink hover:underline" />}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
