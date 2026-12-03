import Link from "next/link";
import { guessWho, undoTotem } from "@/app/actions";
import { ActionButton } from "@/components/ActionForm";
import { Mystery } from "@/components/Mystery";
import { TotemGive } from "@/components/TotemForm";
import { Avatar, BannerArt } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FUN_FACTS, FUN_SELECT } from "@/lib/fun";
import { VALUES } from "@/lib/kudos";
import { db } from "@/lib/db";
import { roundFor, weekOf } from "@/lib/guess";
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
  const people = await db.user.findMany({
    where: { active: true, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, jobTitle: true, ...FUN_SELECT, team: { select: { name: true } } },
  });


  const hasFacts = (p: (typeof people)[number]) => FUN_FACTS.some((f) => p[f.key]);
  // Devine qui ? Le portrait mystère de la semaine, la réponse de la semaine passée et les meilleurs détectives.
  const week = weekOf(now);
  const byId = new Map(people.map((p) => [p.id, p]));
  const round = await roundFor(week, people.map((p) => ({ id: p.id, hasFacts: hasFacts(p) })));
  const star = round ? byId.get(round.starId) : undefined;
  const choices = round && star ? round.options.map((id) => byId.get(id)).filter((p) => p !== undefined) : [];
  const [myGuess, bets, pastRounds, pastGuesses] = await Promise.all([
    db.guess.findUnique({ where: { week_userId: { week, userId: user.id } } }),
    db.guess.count({ where: { week } }),
    db.guessRound.findMany({ where: { week: { lt: week } }, orderBy: { week: "desc" }, take: 60 }),
    db.guess.findMany({ where: { week: { lt: week, gte: week - 60 } }, select: { week: true, userId: true, pickId: true } }),
  ]);
  const answers = new Map(pastRounds.map((r) => [r.week, r.starId]));
  const last = pastRounds[0]?.week === week - 1 ? pastRounds[0] : null;
  const lastStar = last ? byId.get(last.starId) : undefined;
  const lastGuesses = pastGuesses.filter((g) => g.week === week - 1);
  const winners = lastGuesses.filter((g) => g.pickId === last?.starId).map((g) => byId.get(g.userId)).filter((p) => p !== undefined);
  const scores = new Map<string, number>();
  for (const g of pastGuesses) if (answers.get(g.week) === g.pickId && byId.has(g.userId)) scores.set(g.userId, (scores.get(g.userId) ?? 0) + 1);
  const podium = [...scores].sort((x, y) => y[1] - x[1] || byId.get(x[0])!.name.localeCompare(byId.get(y[0])!.name)).slice(0, 3);
  const mine = people.find((p) => p.id === user.id);
  const answered = Boolean(mine && hasFacts(mine));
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
          <p className="mb-1 text-[12.5px] font-medium text-white/65">Dix valeurs, vécues au quotidien</p>
          <h1 className="h1 !text-white">Vie d'équipe</h1>
          <p className="mt-1.5 max-w-md text-sm text-white/75">Qui tient les totems en ce moment, et de quoi faire connaissance avec tes collègues.</p>
        </div>
      </header>

      <section className="rise mb-6" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="h2">Les totems</h2>
          <p className="text-[13px] text-muted">Remis au débrief à celles et ceux qui incarnent une valeur. Non, ce ne sont pas des totems d'immunité.{admin ? " Toi seul et les autres administrateurs voyez le bouton de remise." : ""}</p>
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
              {admin && <TotemGive value={t.key} label={t.label} people={people.map((p) => ({ id: p.id, name: p.name }))} />}
            </article>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 md:grid-cols-2">
          {riddle && options && (
            <section className="card pop rise p-5" style={{ "--i": 2, "--pop": "#7c5cd633" } as React.CSSProperties}>
              <h2 className="eyebrow mb-3">L'inconnu mystère</h2>
              <Mystery day={ymd(now)} clue={riddle.clue} options={options} answer={riddle.name} />
            </section>
          )}

          <section className="card pop rise p-5" style={{ "--i": 2, "--pop": "#ff983855" } as React.CSSProperties}>
            <h2 className="eyebrow mb-3">Devine qui ? · le portrait de la semaine</h2>
            {star && choices.length >= 2 ? (
              <>
                <dl className="space-y-2.5 text-[13.5px]">
                  {FUN_FACTS.map((f) => [f.theirs, star[f.key]])
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-[12px] text-muted">{label}</dt>
                        <dd className="font-semibold">{value}</dd>
                      </div>
                    ))}
                </dl>
                {star.id === user.id ? (
                  <p className="mt-4 rounded-xl bg-brand-soft px-3 py-2.5 text-[13px] font-semibold">C'est toi le portrait mystère cette semaine. Chut ! {bets > 0 ? `${bets} pari${bets > 1 ? "s" : ""} déjà posé${bets > 1 ? "s" : ""}.` : ""}</p>
                ) : myGuess ? (
                  <p className="mt-4 rounded-xl bg-brand-soft px-3 py-2.5 text-[13px]">
                    Tu as parié sur <b>{byId.get(myGuess.pickId)?.name ?? "quelqu'un"}</b>. Réponse lundi, pas de triche d'ici là. {bets > 1 ? `${bets} paris posés.` : ""}
                  </p>
                ) : (
                  <>
                    <p className="mt-4 mb-2 text-[13px] text-muted">Qui est-ce ? Un seul pari, réponse lundi.</p>
                    <div className="grid grid-cols-2 gap-2">
                      {choices.map((c) => (
                        <ActionButton key={c.id} action={guessWho.bind(null, c.id)} label={c.name} className="rounded-xl border-2 border-line bg-white px-3 py-2 text-left text-[13px] font-semibold transition-all hover:border-brand hover:bg-brand-soft" />
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="text-sm text-muted">Pas encore de portrait mystère : il faut que quelques personnes racontent leurs faits insolites.</p>
            )}
            {last && lastStar && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="mb-2 text-[12px] text-muted">La semaine dernière, c'était</p>
                <div className="flex items-center gap-3">
                  <Avatar name={lastStar.name} size={40} photo={photo(lastStar.id)} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold">{lastStar.name}</div>
                    <div className="truncate text-[12px] text-muted">{[cleanTitle(lastStar.jobTitle), lastStar.team?.name].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
                <p className="mt-2 text-[13px]">
                  {lastGuesses.length === 0 ? "Personne n'avait parié." : winners.length === 0 ? `Personne n'a trouvé, sur ${lastGuesses.length} pari${lastGuesses.length > 1 ? "s" : ""}. Bien caché !` : <>Bravo à <b>{winners.map((w) => w.name.split(" ")[0]).join(", ")}</b> ({winners.length} sur {lastGuesses.length}).</>}
                </p>
              </div>
            )}
            {podium.length > 0 && (
              <p className="mt-3 text-[12.5px] text-muted">
                Meilleurs détectives : {podium.map(([id, n]) => `${byId.get(id)!.name.split(" ")[0]} (${n})`).join(", ")}
              </p>
            )}
            {!answered && (
              <Link href="/profil" className="mt-4 block text-[13px] font-semibold text-brand hover:underline">
                Raconter mes faits insolites pour être un prochain portrait mystère
              </Link>
            )}
          </section>
      </div>
    </>
  );
}
