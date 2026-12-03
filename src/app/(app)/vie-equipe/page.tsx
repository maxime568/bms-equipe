import Link from "next/link";
import { removeKudo } from "@/app/actions";
import { ActionButton } from "@/components/ActionForm";
import { KudoForm } from "@/components/KudoForm";
import { Avatar, BannerArt } from "@/components/ui";
import { isHR, requireUser } from "@/lib/auth";
import { KUDO_KINDS } from "@/lib/kudos";
import { db } from "@/lib/db";
import { photoOf } from "@/lib/photos";
import { cleanTitle, today as currentDay } from "@/lib/rules";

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
      select: { id: true, name: true, jobTitle: true, funFood: true, funTalent: true, funPlace: true, team: { select: { name: true } } },
    }),
    db.kudo.findMany({ orderBy: { createdAt: "desc" }, take: 60, include: { from: { select: { id: true, name: true } }, to: { select: { id: true, name: true } } } }),
    db.kudo.count({ where: { createdAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } } }),
  ]);

  // Portrait de la semaine : une personne différente chaque semaine, parmi celles qui ont répondu dans leur profil.
  const known = people.filter((p) => p.funFood || p.funTalent || p.funPlace).sort((a, b) => a.id.localeCompare(b.id));
  const star = known.length ? known[Math.floor(now.getTime() / (7 * 86_400_000)) % known.length] : null;
  const mine = people.find((p) => p.id === user.id);
  const answered = Boolean(mine && (mine.funFood || mine.funTalent || mine.funPlace));
  const kindOf = (key: string) => KUDO_KINDS.find((k) => k.key === key) ?? KUDO_KINDS[0];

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

      <div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="card rise p-5" style={{ "--i": 1 } as React.CSSProperties}>
            <h2 className="h2 mb-3">Dire bravo</h2>
            <KudoForm people={people.filter((p) => p.id !== user.id).map((p) => ({ id: p.id, name: p.name }))} />
          </section>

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
                  {[
                    ["Son plat préféré", star.funFood],
                    ["Son talent caché", star.funTalent],
                    ["Sa destination de rêve", star.funPlace],
                  ]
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
                Répondre aux trois questions dans mon profil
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
