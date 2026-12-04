import Link from "next/link";
import { Celebrate } from "@/components/Celebrate";
import { CountUp } from "@/components/Gauge";
import { HolidayWorkedDialog, RequestDialog } from "@/components/RequestDialog";
import { RequestRow } from "@/components/RequestRow";
import { YearCalendar } from "@/components/YearCalendar";
import { Avatar, BannerArt, type Mood, fr } from "@/components/ui";
import type { User } from "@prisma/client";
import { canSeeDetails } from "@/lib/auth";
import { FUN_FACTS, FUN_SELECT } from "@/lib/fun";
import { valueOf } from "@/lib/kudos";
import { photoOf } from "@/lib/photos";
import { profileCompletion, profileMissing } from "@/lib/profile";
import { summaryFor } from "@/lib/balances";
import { db } from "@/lib/db";
import { dayMarks, dialogData } from "@/lib/queries";
import { addDays, formatDate, formatRange, isLastWednesday, today as currentDay, utc, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

/**
 * L'espace d'un salarié : soldes, absences, calendrier de l'année.
 * `viewer` est la personne qui regarde. Quand la RH ouvre l'espace de quelqu'un d'autre,
 * elle voit exactement ce que voit le salarié, sans pouvoir agir à sa place depuis cet écran.
 */
/**
 * L'espace d'une personne. « accueil » : la vie de l'équipe du jour et un résumé de ses compteurs.
 * « conges » : ses compteurs, son agenda de l'année et ses demandes. La RH qui regarde l'espace de quelqu'un voit la partie congés.
 */
export async function Space({ user, viewer, annee, basePath, part = "conges" }: { user: User; viewer: User; annee?: string; basePath: string; part?: "accueil" | "conges" }) {
  const readOnly = viewer.id !== user.id;
  const home = part === "accueil" && !readOnly;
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
  // Aujourd'hui chez BMS : tout le monde voit qui est absent ou en télétravail, sans le motif (comme dans l'organigramme).
  const everyoneOut = readOnly
    ? []
    : await db.leaveRequest.findMany({
        where: { status: "APPROUVEE", startDate: { lte: now }, endDate: { gte: now }, user: { active: true } },
        select: { user: { select: { id: true, name: true } }, type: { select: { counter: true } } },
        orderBy: { user: { name: "asc" } },
      });
  const unique = (rows: typeof everyoneOut) => [...new Map(rows.map((r) => [r.user.id, r.user])).values()];
  const absent = unique(everyoneOut.filter((r) => r.type.counter !== "TELETRAVAIL"));
  const remote = unique(everyoneOut.filter((r) => r.type.counter === "TELETRAVAIL")).filter((p) => !absent.some((a) => a.id === p.id));
  // Les cartes d'anniversaire couvrent la semaine en cours, jusqu'à dimanche inclus.
  const toSunday = (7 - now.getUTCDay()) % 7;
  const birthdays = (
    await db.user.findMany({
      where: {
        active: true,
        OR: [{ endDate: null }, { endDate: { gte: now } }],
        showBirthday: true,
        birthDate: { not: null },
        id: { not: user.id },
      },
      select: { id: true, name: true, birthDate: true },
    })
  )
    .map((p) => {
      let date = utc(now.getUTCFullYear(), p.birthDate!.getUTCMonth(), p.birthDate!.getUTCDate());
      if (date < now) date = utc(now.getUTCFullYear() + 1, p.birthDate!.getUTCMonth(), p.birthDate!.getUTCDate());
      return {
        id: p.id,
        name: p.name,
        date,
        inDays: Math.round((date.getTime() - now.getTime()) / 86_400_000),
      };
    })
    .filter((b) => b.inDays <= toSunday)
    .sort((a, b) => a.inDays - b.inDays)
    .slice(0, 8);
  // Le bandeau suit le moment : anniversaire, veille de congés, sinon l'heure qu'il est à Maurice.
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Indian/Mauritius" }).format(new Date()));
  const myBirthday = !readOnly && user.birthDate?.getUTCMonth() === now.getUTCMonth() && user.birthDate?.getUTCDate() === now.getUTCDate();
  const mood: Mood = myBirthday ? "fete" : !readOnly && daysToNext === 1 ? "depart" : hour < 11 ? "matin" : hour < 17 ? "jour" : "soir";
  const hello = myBirthday ? "Joyeux anniversaire" : mood === "soir" ? "Bonsoir" : "Bonjour";
  // Chemin parcouru entre le jour où l'absence a été posée et son premier jour.
  const trip = next ? Math.min(0.96, Math.max(0.04, (now.getTime() - next.createdAt.getTime()) / Math.max(next.startDate.getTime() - next.createdAt.getTime(), 86_400_000))) : 0;

  // À la une : une nouvelle par jour, parmi ce qui se passe dans l'équipe. Ce qui tombe aujourd'hui passe devant.
  const colleagues = await db.user.findMany({
    where: { active: true, id: { not: user.id }, startDate: { not: null }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    select: { id: true, name: true, jobTitle: true, startDate: true, team: { select: { name: true } } },
  });
  const inDaysOf = (d: Date) => {
    let date = utc(now.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (date < now) date = utc(now.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate());
    return { date, inDays: Math.round((date.getTime() - now.getTime()) / 86_400_000) };
  };
  const jubilees: { id: string; name: string; date: Date; inDays: number; years: number }[] = [];
  const arrivals: { id: string; name: string; team: string; date: Date; first: boolean; soon: boolean }[] = [];
  for (const c of colleagues) {
    const since = Math.round((now.getTime() - c.startDate!.getTime()) / 86_400_000);
    // Les arrivées ont leur carte de bienvenue dans « Aujourd'hui chez BMS », pendant leur première semaine.
    if (since >= -7 && since <= 7) arrivals.push({ id: c.id, name: c.name, team: c.team?.name ?? "", date: c.startDate!, first: since === 0, soon: since < 0 });
    else if (since < 0 || since <= 30) continue;
    else {
      const { date, inDays } = inDaysOf(c.startDate!);
      const years = date.getUTCFullYear() - c.startDate!.getUTCFullYear();
      // Les anniversaires d'ancienneté ont leur carte, à côté des anniversaires.
      if (inDays <= toSunday && years >= 1) jubilees.push({ id: c.id, name: c.name, date, inDays, years });
    }
  }
  if (user.startDate) {
    const { date, inDays } = inDaysOf(user.startDate);
    const years = date.getUTCFullYear() - user.startDate.getUTCFullYear();
    if (inDays <= toSunday && years >= 1) jubilees.push({ id: user.id, name: user.name, date, inDays, years });
  }
  // Le prochain jour férié a sa carte, au même format que les anniversaires.
  const holiday = Object.entries(ctx.holidayNames).filter(([d]) => d >= ymd(now)).sort()[0];
  const feast = holiday ? { name: holiday[1], date: new Date(`${holiday[0]}T00:00:00Z`), inDays: Math.round((new Date(`${holiday[0]}T00:00:00Z`).getTime() - now.getTime()) / 86_400_000) } : null;
  // Le dernier mercredi du mois, l'après-midi est offerte : sa carte apparaît dans la semaine qui précède.
  let wednesday: { date: Date; inDays: number } | null = null;
  if (ctx.rules.lastWednesdayOff) {
    for (let n = 0; n <= 7 && !wednesday; n++) {
      const d = addDays(now, n);
      if (isLastWednesday(d) && !ctx.holidays.has(ymd(d))) wednesday = { date: d, inDays: n };
    }
  }
  // Le saviez-vous ? Un fait insolite d'un collègue, différent chaque jour et pour chacun.
  const facts = readOnly
    ? []
    : (await db.user.findMany({ where: { active: true, id: { not: user.id }, AND: [{ OR: [{ endDate: null }, { endDate: { gte: now } }] }, { OR: FUN_FACTS.map((f) => ({ [f.key]: { not: "" } })) }] }, select: { id: true, name: true, ...FUN_SELECT }, orderBy: { id: "asc" } })).flatMap((p) =>
        FUN_FACTS.filter((f) => p[f.key]).map((f) => ({ id: p.id, name: p.name, label: f.about(p.name.split(" ")[0]), value: p[f.key] })),
      );
  const trivia = facts.length ? facts[(Math.floor(now.getTime() / 86_400_000) * 7 + user.id.charCodeAt(user.id.length - 1)) % facts.length] : null;

  // Bonnes nouvelles des 14 derniers jours, fêtées une seule fois par des confettis.
  const since = addDays(now, -14);
  const paid = readOnly ? [] : await db.expense.findMany({ where: { userId: user.id, status: "REMBOURSEE", paidAt: { gte: since } }, select: { id: true } });
  const myTotems = readOnly ? [] : await db.totem.findMany({ where: { toId: user.id, givenAt: { gte: since } }, select: { id: true, value: true } });
  const party = readOnly
    ? []
    : [
        ...(myBirthday ? [{ id: `anniv-${now.getUTCFullYear()}`, text: `Joyeux anniversaire ${firstName} !` }] : []),
        ...myTotems.map((t) => ({ id: t.id, text: `Tu as reçu le totem ${valueOf(t.value)?.label ?? ""} !` })),
        ...requests.filter((r) => r.status === "APPROUVEE" && r.source === "OUTIL" && r.decidedAt && r.decidedAt >= since && r.decidedById && r.decidedById !== user.id && r.endDate >= now).map((r) => ({ id: r.id, text: `${r.type.name} validé : ${formatRange(r.startDate, r.endDate, r.part)}.` })),
        ...paid.map((e) => ({ id: e.id, text: "Ta note de frais a été remboursée." })),
      ];

  const leaveTotal = summary.leave.entitlement + summary.leave.carried + summary.leave.credits;
  const isCurrent = year === now.getUTCFullYear();

  return (
    <>
      {home && party.length > 0 && <Celebrate items={party} />}
      <header className="banner rise mb-6 px-6 py-7 md:px-9 md:py-9" data-mood={mood}>
        <BannerArt mood={mood} />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <div className="rounded-full bg-white ring-2 ring-white/40 max-sm:hidden">
              <Avatar name={user.name} size={64} photo={photo(user.id)} />
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-[12.5px] font-medium text-white/65 first-letter:uppercase">{readOnly ? `Tu vois l'espace de ${user.name}, tel qu'il s'affiche pour lui ou elle` : formatRange(now, now)}</p>
              <h1 className="h1 !text-white">{readOnly ? user.name : home ? `${hello} ${firstName}` : "Mes congés et absences"}</h1>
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

      {home && (
        <section className="rise mb-6" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="h2">Aujourd'hui chez BMS</h2>
            {!user.birthDate && (
              <Link href="/profil" className="text-[13px] font-semibold text-brand hover:underline">
                Renseigner mon anniversaire
              </Link>
            )}
          </div>
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {[
              { title: "Off aujourd'hui", href: "/calendrier?equipe=toutes&qui=absents", people: absent, color: "text-ink", empty: "Personne en congé ou absent." },
              { title: "En télétravail aujourd'hui", href: "/calendrier?equipe=toutes&qui=teletravail", people: remote, color: "text-[#7c5cd6]", empty: "Personne en télétravail." },
            ].map((box) => (
              <Link key={box.title} href={box.href} className="card lift flex min-w-[220px] flex-1 flex-col p-4">
                <span className="text-[13px] font-semibold">{box.title}</span>
                <span className={`display mt-1 text-3xl ${box.color}`}>{box.people.length}</span>
                <div className="mt-2 flex min-h-8 -space-x-2">
                  {box.people.slice(0, 8).map((p) => (
                    <span key={p.id} className="rounded-full ring-2 ring-white" title={p.name}>
                      <Avatar name={p.name} size={32} photo={photo(p.id)} />
                    </span>
                  ))}
                  {box.people.length > 8 && <span className="flex size-8 items-center justify-center rounded-full bg-page text-[11px] font-semibold text-muted ring-2 ring-white">+{box.people.length - 8}</span>}
                  {box.people.length === 0 && <span className="self-center text-[12.5px] text-muted">{box.empty}</span>}
                </div>
                {box.people.length > 0 && <span className="mt-2 truncate text-[12.5px] text-muted">{box.people.map((p) => p.name.split(" ")[0]).join(", ")}</span>}
              </Link>
            ))}
            {arrivals.map((a) => (
              <div key={a.id} className="card relative flex w-[190px] shrink-0 flex-col items-center overflow-hidden p-4 text-center">
                <div className="absolute inset-x-0 top-0 h-14" style={{ background: "linear-gradient(120deg, #c9f0ea, #d9ecfb)" }} />
                <div className="relative rounded-full ring-4 ring-white">
                  <Avatar name={a.name} size={64} photo={photo(a.id)} />
                </div>
                <div className="mt-2 w-full truncate text-[13.5px] font-bold">{a.name}</div>
                <div className="text-[12.5px] font-semibold text-lagoon">{a.first ? "Premier jour, bienvenue ! 👋" : a.soon ? `Arrive le ${formatDate(a.date, false)} 👋` : "Vient d'arriver 👋"}</div>
                <div className="mt-2 w-full truncate rounded-lg border border-line px-2.5 py-1.5 text-[12px] text-muted">{a.team ? `Équipe ${a.team}` : "Nouvelle recrue"}</div>
              </div>
            ))}
            {[...birthdays.map((b) => ({ ...b, years: 0 })), ...jubilees].sort((x, y) => x.inDays - y.inDays).slice(0, 12).map((b) => (
              <div key={`${b.id}-${b.years}`} className={`card relative flex w-[190px] shrink-0 flex-col items-center overflow-hidden p-4 text-center ${b.inDays === 0 ? "bday" : ""}`}>
                {b.inDays === 0 && (
                  <span className="bday-confetti" aria-hidden="true">
                    {[8, 22, 38, 55, 70, 86].map((left, i) => (
                      <i key={left} style={{ left: `${left}%`, animationDelay: `${i * 0.45}s`, background: ["#ff9838", "#ee4c74", "#0fa89b", "#7c5cd6"][i % 4] }} />
                    ))}
                  </span>
                )}
                <div className="absolute inset-x-0 top-0 h-14" style={{ background: b.inDays === 0 ? "linear-gradient(120deg, #ffd9b0, #ffc2d1)" : b.years ? "linear-gradient(120deg, #fff0c9, #ffe1cf)" : "linear-gradient(120deg, #f1ecfb, #e3f5f2)" }} />
                <div className="relative rounded-full ring-4 ring-white">
                  <Avatar name={b.name} size={64} photo={photo(b.id)} />
                </div>
                <div className="mt-2 w-full truncate text-[13.5px] font-bold">{b.name}</div>
                <div className={`text-[12.5px] ${b.inDays === 0 ? "font-semibold text-[#a85a0b]" : "text-muted"}`}>{b.years ? `${b.years} an${b.years > 1 ? "s" : ""} chez BMS${b.inDays === 0 ? " aujourd'hui !" : b.inDays === 1 ? " demain" : ""} 🎉` : b.inDays === 0 ? "C'est aujourd'hui ! 🎂" : b.inDays === 1 ? "Anniversaire demain 🎂" : "Anniversaire 🎂"}</div>
                <div className="mt-2 rounded-lg border border-line px-2.5 py-1 text-center leading-none">
                  <span className="block text-[10px] font-bold text-hibiscus uppercase">{b.date.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span>
                  <span className="text-[15px] font-bold">{b.date.getUTCDate()}</span>
                </div>
              </div>
            ))}
            {wednesday && (
              <div className={`card relative flex w-[190px] shrink-0 flex-col items-center overflow-hidden p-4 text-center ${wednesday.inDays === 0 ? "bday" : ""}`}>
                <div className="absolute inset-x-0 top-0 h-14" style={{ background: "linear-gradient(120deg, #d4f3ee, #e6dcfb)" }} />
                <div className="relative flex size-16 flex-col items-center justify-center rounded-full bg-white leading-none ring-4 ring-white" style={{ boxShadow: "inset 0 0 0 1px var(--color-line)" }}>
                  <span className="text-[10px] font-bold text-hibiscus uppercase">{wednesday.date.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span>
                  <span className="display mt-0.5 text-2xl">{wednesday.date.getUTCDate()}</span>
                </div>
                <div className="mt-2 w-full truncate text-[13.5px] font-bold">Après-midi offerte</div>
                <div className={`text-[12.5px] ${wednesday.inDays === 0 ? "font-semibold text-[#a85a0b]" : "text-muted"}`}>{wednesday.inDays === 0 ? "C'est cet après-midi ! 🌴" : wednesday.inDays === 1 ? "Demain après-midi 🌴" : `Dans ${wednesday.inDays} jours`}</div>
                <div className="mt-2 w-full truncate rounded-lg border border-line px-2.5 py-1.5 text-[12px] text-muted">Dernier mercredi</div>
              </div>
            )}
            {feast && (
              <div className="card relative flex w-[190px] shrink-0 flex-col items-center overflow-hidden p-4 text-center">
                <div className="absolute inset-x-0 top-0 h-14" style={{ background: "linear-gradient(120deg, #ffe7cc, #fff3d6)" }} />
                <div className="relative flex size-16 flex-col items-center justify-center rounded-full bg-white leading-none ring-4 ring-white" style={{ boxShadow: "inset 0 0 0 1px var(--color-line)" }}>
                  <span className="text-[10px] font-bold text-hibiscus uppercase">{feast.date.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span>
                  <span className="display mt-0.5 text-2xl">{feast.date.getUTCDate()}</span>
                </div>
                <div className="mt-2 w-full truncate text-[13.5px] font-bold">{feast.name}</div>
                <div className={`text-[12.5px] ${feast.inDays === 0 ? "font-semibold text-[#a85a0b]" : "text-muted"}`}>{feast.inDays === 0 ? "Férié aujourd'hui 🌴" : feast.inDays === 1 ? "Férié demain 🌴" : `Jour férié dans ${feast.inDays} jours`}</div>
                <div className="mt-2 w-full truncate rounded-lg border border-line px-2.5 py-1.5 text-[12px] text-muted capitalize">{feast.date.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" })}</div>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <section className="card pop rise p-5" style={{ "--i": 1, "--pop": "#0fa89b33" } as React.CSSProperties}>
          <div className="flex items-center justify-between">
            <h2 className="eyebrow">Congés {year}</h2>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="display text-[40px] leading-none text-ink"><CountUp value={summary.unlimited ? summary.leave.taken + summary.leave.pending : summary.leave.available} /></span>
            <span className="text-[13px] text-muted">{summary.unlimited ? "jours pris ou posés" : "jours disponibles"}</span>
          </div>
          <Meter value={summary.unlimited ? 1 : summary.leave.available} total={summary.unlimited ? 1 : Math.max(leaveTotal, 1)} color="#0fa89b" />
          {summary.unlimited ? (
            <p className="text-[13px] text-muted">Congés illimités : pas de plafond.</p>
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
            <span className="display text-[40px] leading-none text-ink"><CountUp value={summary.unlimited ? summary.remote.taken + summary.remote.pending : summary.remote.left} /></span>
            <span className="text-[13px] text-muted">{summary.unlimited ? "jours pris ou posés" : "jours restants"}</span>
          </div>
          <Meter value={summary.unlimited ? 1 : summary.remote.left} total={summary.unlimited ? 1 : Math.max(summary.remote.quota, 1)} color="#7c5cd6" />
          <p className="text-[13px] text-muted">{summary.unlimited ? "Télétravail illimité : pas de plafond." : `${fr(summary.remote.taken + summary.remote.pending)} j posés sur ${fr(summary.remote.quota)}.`}</p>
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
              <div className="trip" aria-hidden="true">
                <span className="trip-dot" style={{ left: `calc((100% - 30px) * ${trip.toFixed(3)})` }} />
                <svg className="absolute top-0 right-0" width="20" height="22" viewBox="0 0 20 22" fill="none">
                  <path d="M10 21V9" stroke="#7a4a1e" strokeWidth="2" strokeLinecap="round" />
                  <path d="M10 9C6 5 3 5 1 7c3 0 6 0 9 2zm0 0c4-4 7-4 9-2-3 0-6 0-9 2zm0 0C9 5 6 2 3 2c3 1 5 4 7 7zm0 0c1-4 4-7 7-7-3 1-5 4-7 7z" fill="#0fa89b" />
                </svg>
              </div>
              <p className="mt-2 text-[13px] text-muted">
                <b className="font-semibold text-ink">{daysToNext === 1 ? "C'est demain !" : `Plus que ${daysToNext} jours`}</b> · <span className="first-letter:uppercase">{formatRange(next.startDate, next.endDate, next.part)}</span>
              </p>
            </>
          ) : (
            <>
              <div className="display mt-2 text-[40px] leading-none text-[#c9c4d1]">—</div>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">{summary.unlimited ? "Rien de posé pour l'instant." : `Il te reste ${fr(summary.leave.available)} j à poser${summary.leave.available > ctx.rules.carryOverMax ? `. Seuls ${fr(ctx.rules.carryOverMax)} passent sur l'année suivante.` : "."}`}</p>
            </>
          )}
        </section>
      </div>

      {home && (
        <Link href="/conges" className="rise -mt-2 mb-6 block text-right text-[13px] font-semibold text-brand hover:underline">
          Voir mon agenda et mes demandes ›
        </Link>
      )}

      {(readOnly ? around.length > 0 : home) && (
        <div className="rise mb-6 flex flex-wrap gap-3" style={{ "--i": 4 } as React.CSSProperties}>
          {around.length > 0 && (
            <div className="card flex items-center gap-3 px-4 py-3">
              <div className="flex -space-x-2">
                {around.slice(0, 5).map((a, i) => (
                  <span key={`${a.id}-${i}`} className="rounded-full ring-2 ring-white" title={`${a.name} · ${a.label}`}>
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
          {trivia && (
            <Link href="/vie-equipe" className="card lift flex items-center gap-3 px-4 py-3" style={{ background: "linear-gradient(100deg, #f1ecfb, #fff 70%)" }}>
              <Avatar name={trivia.name} size={36} photo={photo(trivia.id)} />
              <div className="text-[13px] leading-tight">
                <span className="mb-0.5 block text-[11px] font-semibold tracking-wide text-[#5b3fc4] uppercase">Le saviez-vous ?</span>
                <span className="text-muted">{trivia.label} :</span> <b>{trivia.value}</b>
              </div>
            </Link>
          )}
          {completion < 100 && !readOnly && (
            <Link href="/profil" className="card lift flex items-center gap-3 px-4 py-3">
              <span className="display shrink-0 text-xl whitespace-nowrap text-ink">{completion} %</span>
              <div className="text-[13px] leading-tight">
                <b>Complète ton profil</b>
                <span className="block text-muted first-letter:uppercase">{profileMissing(user).slice(0, 3).join(", ")}{profileMissing(user).length > 3 ? "…" : ""}</span>
              </div>
            </Link>
          )}
        </div>
      )}

      {!home && (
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
      )}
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
