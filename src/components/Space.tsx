import Link from "next/link";
import { CountUp } from "@/components/Gauge";
import { HolidayWorkedDialog, RequestDialog } from "@/components/RequestDialog";
import { RequestRow } from "@/components/RequestRow";
import { YearCalendar } from "@/components/YearCalendar";
import { Avatar, BannerArt, Glyph, fr } from "@/components/ui";
import type { User } from "@prisma/client";
import { canSeeDetails } from "@/lib/auth";
import { photoOf } from "@/lib/photos";
import { profileCompletion } from "@/lib/profile";
import { summaryFor } from "@/lib/balances";
import { db } from "@/lib/db";
import { dayMarks, dialogData } from "@/lib/queries";
import { addDays, formatDate, formatRange, today as currentDay, utc, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

/**
 * L'espace d'un salarié : soldes, absences, calendrier de l'année.
 * `viewer` est la personne qui regarde. Quand la RH ouvre l'espace de quelqu'un d'autre,
 * elle voit exactement ce que voit le salarié, sans pouvoir agir à sa place depuis cet écran.
 */
export async function Space({ user, viewer, annee, basePath }: { user: User; viewer: User; annee?: string; basePath: string }) {
  const readOnly = viewer.id !== user.id;
  const photo = await photoOf();
  const now = currentDay();
  const year = /^\d{4}$/.test(annee ?? "") ? Number(annee) : now.getUTCFullYear();
  const ctx = await loadContext();
  const [summary, requests, credits, manager, dialog] = await Promise.all([
    summaryFor(user, year, ctx.rules),
    db.leaveRequest.findMany({
      where: {
        userId: user.id,
        startDate: { lte: utc(year + 1, 11, 31) },
        endDate: { gte: utc(year, 0, 1) },
      },
      include: {
        type: true,
        approver: { select: { name: true } },
        documents: { select: { id: true } },
      },
      orderBy: { startDate: "asc" },
    }),
    db.credit.findMany({
      where: { userId: user.id, year, kind: { not: "REPORT" } },
      orderBy: { createdAt: "desc" },
    }),
    user.managerId
      ? db.user.findUnique({
          where: { id: user.managerId },
          select: { name: true },
        })
      : null,
    dialogData(user.id),
  ]);

  const live = requests.filter((r) => r.status === "APPROUVEE" || r.status === "EN_ATTENTE");
  const upcoming = live.filter((r) => r.endDate >= now);
  const past = requests.filter((r) => r.endDate < now && r.startDate.getUTCFullYear() <= year).reverse();
  const next = upcoming.find((r) => r.status === "APPROUVEE" && r.startDate > now && r.type.counter !== "TELETRAVAIL");
  const daysToNext = next ? Math.round((next.startDate.getTime() - now.getTime()) / 86_400_000) : null;
  const marks = dayMarks(live);
  const taken = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v.color]));
  const recentHolidays = Object.entries(ctx.holidayNames)
    .filter(([d]) => d <= ymd(addDays(now, 31)) && d >= ymd(addDays(now, -120)))
    .map(([date, name]) => ({ date, name }))
    .reverse();
  const firstName = user.name.split(" ")[0];
  const completion = profileCompletion(user);

  // Autour de moi aujourd'hui : mon manager, ses autres équipiers et ma propre équipe.
  const circle = await db.user.findMany({
    where: {
      active: true,
      id: { not: user.id },
      OR: [{ managerId: user.id }, ...(user.managerId ? [{ managerId: user.managerId }, { id: user.managerId }] : [])],
    },
    select: { id: true },
  });
  const outToday = await db.leaveRequest.findMany({
    where: {
      userId: { in: circle.map((c) => c.id) },
      status: "APPROUVEE",
      startDate: { lte: now },
      endDate: { gte: now },
    },
    include: { user: { select: { id: true, name: true } }, type: true },
  });
  const around = await Promise.all(
    outToday.map(async (r) => ({
      id: r.user.id,
      name: r.user.name,
      label: r.type.counter === "TELETRAVAIL" ? "Télétravail" : (await canSeeDetails(user, r.user.id)) ? r.type.name : "Absent·e",
    })),
  );
  const birthdays = (
    await db.user.findMany({
      where: {
        active: true,
        showBirthday: true,
        birthDate: { not: null },
        id: { not: user.id },
      },
      select: { name: true, birthDate: true },
    })
  )
    .map((p) => {
      let date = utc(now.getUTCFullYear(), p.birthDate!.getUTCMonth(), p.birthDate!.getUTCDate());
      if (date < now) date = utc(now.getUTCFullYear() + 1, p.birthDate!.getUTCMonth(), p.birthDate!.getUTCDate());
      return {
        name: p.name,
        date,
        inDays: Math.round((date.getTime() - now.getTime()) / 86_400_000),
      };
    })
    .filter((b) => b.inDays <= 7)
    .sort((a, b) => a.inDays - b.inDays)
    .slice(0, 8);
  const leaveTotal = summary.leave.entitlement + summary.leave.carried + summary.leave.credits;
  const isCurrent = year === now.getUTCFullYear();

  return (
    <>
      <header className="banner rise mb-6 px-6 py-7 md:px-9 md:py-9">
        <BannerArt />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <div className="rounded-full bg-white ring-2 ring-white/40 max-sm:hidden">
              <Avatar name={user.name} size={64} photo={photo(user.id)} />
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-[12.5px] font-medium text-white/65 first-letter:uppercase">{readOnly ? `Tu vois l'espace de ${user.name}, tel qu'il s'affiche pour lui ou elle` : formatRange(now, now)}</p>
              <h1 className="h1 !text-white">{readOnly ? user.name : `Bonjour ${firstName}`}</h1>
              <p className="mt-1.5 text-sm text-white/75">
                {next ? (
                  <>
                    Prochaine absence <b className="font-semibold text-white">{daysToNext === 1 ? "demain" : `dans ${daysToNext} jours`}</b> : {formatRange(next.startDate, next.endDate, next.part)}.
                  </>
                ) : (
                  "Aucune absence prévue pour l'instant."
                )}
              </p>
            </div>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <HolidayWorkedDialog holidays={recentHolidays} className="btn btn-glass" />
              <RequestDialog types={dialog.types} people={dialog.people} holidays={ctx.holidayNames} lastWednesdayOff={ctx.rules.lastWednesdayOff} today={ymd(now)} managerName={user.policy === "DIRECTION" ? null : (manager?.name ?? null)} taken={taken} floating className="btn btn-sun max-md:hidden" />
            </div>
          )}
        </div>
      </header>

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <section className="card pop rise p-5" style={{ "--i": 1, "--pop": "#0fa89b33" } as React.CSSProperties}>
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Congés {year}</h2>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="display text-[40px] leading-none text-ink">{summary.unlimited ? "Illimité" : <CountUp value={summary.leave.available} />}</span>
            {!summary.unlimited && <span className="text-[13px] text-muted">jours disponibles</span>}
          </div>
          <Meter value={summary.unlimited ? 1 : summary.leave.available} total={summary.unlimited ? 1 : Math.max(leaveTotal, 1)} color="#0fa89b" />
          {summary.unlimited ? (
            <p className="text-[13px] text-muted">{fr(summary.leave.taken)} j pris cette année.</p>
          ) : (
            <dl className="space-y-1 text-[13px] text-muted">
              <Line label="Droit de l'année" value={summary.leave.entitlement} />
              {summary.leave.carried > 0 && <Line label="Report" value={summary.leave.carried} sign />}
              {summary.leave.credits !== 0 && <Line label="Fériés travaillés" value={summary.leave.credits} sign />}
              <Line label="Pris ou posés" value={-summary.leave.taken} sign />
              {summary.leave.pending > 0 && <Line label="En attente" value={-summary.leave.pending} sign />}
            </dl>
          )}
        </section>

        <section className="card pop rise p-5" style={{ "--i": 2, "--pop": "#7c5cd633" } as React.CSSProperties}>
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Télétravail {year}</h2>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="display text-[40px] leading-none text-ink">{summary.unlimited ? "Illimité" : <CountUp value={summary.remote.left} />}</span>
            {!summary.unlimited && <span className="text-[13px] text-muted">jours restants</span>}
          </div>
          <Meter value={summary.unlimited ? 1 : summary.remote.left} total={summary.unlimited ? 1 : Math.max(summary.remote.quota, 1)} color="#7c5cd6" />
          <p className="text-[13px] text-muted">{summary.unlimited ? `${fr(summary.remote.taken)} j pris cette année.` : `${fr(summary.remote.taken + summary.remote.pending)} j posés sur ${fr(summary.remote.quota)}.`}</p>
        </section>

        <section className="card pop rise p-5" style={{ "--i": 3, "--pop": "#ff983855" } as React.CSSProperties}>
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Prochaine absence</h2>
          </div>
          {next ? (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="display text-[40px] leading-none text-ink">
                  J-
                  <CountUp value={daysToNext ?? 0} />
                </span>
                <span className="text-[13px] text-muted">
                  {next.type.name}, {fr(Number(next.days))} j
                </span>
              </div>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted first-letter:uppercase">{formatRange(next.startDate, next.endDate, next.part)}</p>
            </>
          ) : (
            <>
              <div className="display mt-2 text-[40px] leading-none text-[#c9c4d1]">—</div>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">{summary.unlimited ? "Rien de posé pour l'instant." : `Il te reste ${fr(summary.leave.available)} j à poser${summary.leave.available > ctx.rules.carryOverMax ? `. Seuls ${fr(ctx.rules.carryOverMax)} passent sur l'année suivante.` : "."}`}</p>
            </>
          )}
        </section>
      </div>

      {(around.length > 0 || !readOnly) && (
        <div className="rise mb-6 flex flex-wrap gap-3" style={{ "--i": 4 } as React.CSSProperties}>
          {around.length > 0 && (
            <div className="card flex items-center gap-3 px-4 py-3">
              <div className="flex -space-x-2">
                {around.slice(0, 5).map((a) => (
                  <span key={a.name} className="rounded-full ring-2 ring-white" title={`${a.name} · ${a.label}`}>
                    <Avatar name={a.name} size={32} photo={photo(a.id)} />
                  </span>
                ))}
              </div>
              <div className="text-[13px] leading-tight">
                <b>Aujourd'hui dans ton équipe</b>
                <span className="block text-muted">{around.map((a) => `${a.name.split(" ")[0]} (${a.label.toLowerCase()})`).join(", ")}</span>
              </div>
            </div>
          )}
          {!readOnly && (
            <div className="card flex items-center gap-3 px-4 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-page text-muted">
                <Glyph name="cake" size={18} />
              </span>
              <div className="text-[13px] leading-tight">
                <b>Anniversaires de la semaine</b>
                {birthdays.length > 0 ? <span className="block text-muted">{birthdays.map((b) => `${b.name} (${b.inDays === 0 ? "aujourd'hui !" : b.inDays === 1 ? "demain" : formatDate(b.date, false)})`).join(", ")}</span> : <span className="block text-muted">Aucun dans les 7 jours.</span>}
                {!user.showBirthday && (
                  <Link href="/profil" className="mt-0.5 block font-semibold text-brand hover:underline">
                    Afficher le mien à mes collègues
                  </Link>
                )}
              </div>
            </div>
          )}
          {completion < 100 && !readOnly && (
            <Link href="/profil" className="card lift flex items-center gap-3 px-4 py-3">
              <span className="display text-xl text-ink">{completion} %</span>
              <div className="text-[13px] leading-tight">
                <b>Complète ton profil</b>
                <span className="block text-muted">Téléphone, contact d'urgence, anniversaire</span>
              </div>
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-col gap-6">
        <div className="order-2 grid items-start gap-6 md:grid-cols-2">
          <section className="card rise p-5 md:p-6" style={{ "--i": 4 } as React.CSSProperties}>
            <h2 className="h2 mb-1">À venir</h2>
            {upcoming.length === 0 ? (
              <p className="py-4 text-sm text-muted">Rien de prévu.</p>
            ) : (
              <ul className="divide-y divide-line">
                {upcoming.map((r, i) => (
                  <RequestRow key={r.id} request={r} canCancel={!readOnly && (r.startDate > now || r.status === "EN_ATTENTE")} index={i} />
                ))}
              </ul>
            )}
          </section>

          {credits.length > 0 && (
            <section className="card rise p-5 md:p-6" style={{ "--i": 5 } as React.CSSProperties}>
              <h2 className="h2 mb-2">Jours ajoutés ou retirés en {year}</h2>
              <ul className="divide-y divide-line text-sm">
                {credits.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      {c.reason || "Ajustement"}
                      {c.workedDate && <span className="text-muted"> · {formatDate(c.workedDate)}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {c.status === "EN_ATTENTE" && <span className="badge-amber">En attente</span>}
                      {c.status === "REFUSEE" && <span className="badge-red">Refusé</span>}
                      <b className={Number(c.days) > 0 ? "text-emerald-700" : "text-rose-700"}>
                        {Number(c.days) > 0 ? "+" : ""}
                        {fr(Number(c.days))} j
                      </b>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card rise p-5 md:p-6" style={{ "--i": 6 } as React.CSSProperties}>
            <h2 className="h2 mb-1">Passées</h2>
            {past.length === 0 ? (
              <p className="py-4 text-sm text-muted">Aucune absence passée sur {year}.</p>
            ) : (
              <ul className="divide-y divide-line">
                {past.slice(0, 8).map((r, i) => (
                  <RequestRow key={r.id} request={r} canCancel={false} index={i} />
                ))}
              </ul>
            )}
            {past.length > 8 && <p className="pt-2 text-[13px] text-muted">Et {past.length - 8} autres plus anciennes cette année.</p>}
          </section>
        </div>

        <section className="card rise order-1 p-5 md:p-6" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Link href={`${basePath}?annee=${year - 1}`} scroll={false} className="flex size-9 items-center justify-center rounded-full border border-line hover:border-ink" aria-label="Année précédente">
                ‹
              </Link>
              <h2 className="h2 w-16 text-center">{year}</h2>
              <Link href={`${basePath}?annee=${year + 1}`} scroll={false} className="flex size-9 items-center justify-center rounded-full border border-line hover:border-ink" aria-label="Année suivante">
                ›
              </Link>
              {!isCurrent && (
                <Link href={basePath} scroll={false} className="link ml-1 text-[13px]">
                  Revenir à aujourd'hui
                </Link>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-muted">
              {dialog.types
                .filter((t) => live.some((r) => r.type.name === t.name))
                .map((t) => (
                  <span key={t.id} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-5 rounded-[5px]" style={{ background: t.color }} />
                    {t.name}
                  </span>
                ))}
              {live.some((r) => r.status === "EN_ATTENTE") && (
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-5 rounded-[5px] border-[1.5px] border-dashed border-muted" />
                  En attente
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-[#ffe1c2]" />
                Férié
              </span>
              {ctx.rules.lastWednesdayOff && (
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-brand/35" />
                  Après-midi offerte
                </span>
              )}
            </div>
          </div>
          <YearCalendar key={year} year={year} marks={marks} holidays={ctx.holidayNames} today={ymd(now)} lastWednesdayOff={ctx.rules.lastWednesdayOff} />
        </section>
      </div>
    </>
  );
}

/** Barre fine : la part qui reste d'un compteur. */
function Meter({ value, total, color }: { value: number; total: number; color: string }) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
  return (
    <div className="my-4 h-1.5 overflow-hidden rounded-full bg-[#eeebf2]" role="presentation">
      <div className="bar h-full rounded-full" style={{ width: `${ratio * 100}%`, background: color }} />
    </div>
  );
}

function Line({ label, value, sign = false }: { label: string; value: number; sign?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{label}</dt>
      <dd className="font-medium text-ink">
        {sign && value > 0 ? "+" : ""}
        {fr(value)}
      </dd>
    </div>
  );
}
