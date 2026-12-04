import { photoOf } from "@/lib/photos";
import Link from "next/link";
import { Avatar, PageHeader } from "@/components/ui";
import { isHR, requireUser, visibleUserIds } from "@/lib/auth";
import { db } from "@/lib/db";
import { MONTHS, addDays, formatRange, isLastWednesday, today as currentDay, utc, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

const DOW = ["D", "L", "M", "M", "J", "V", "S"];
const HIDDEN = "#b9afc4";

export default async function TeamCalendarPage({ searchParams }: { searchParams: Promise<{ mois?: string; equipe?: string; qui?: string }> }) {
  const photo = await photoOf();
  const user = await requireUser();
  const params = await searchParams;
  const hr = isHR(user);
  const now = currentDay();
  const match = /^(\d{4})-(\d{2})$/.exec(params.mois ?? "");
  const first = match ? utc(Number(match[1]), Number(match[2]) - 1, 1) : utc(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const last = addDays(utc(first.getUTCFullYear(), first.getUTCMonth() + 1, 1), -1);
  const days: Date[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const month = (offset: number) => ymd(utc(first.getUTCFullYear(), first.getUTCMonth() + offset, 1)).slice(0, 7);

  const [teams, ctx, scope] = await Promise.all([db.team.findMany({ orderBy: { name: "asc" } }), loadContext(), visibleUserIds(user)]);
  // « Absents » ou « En télétravail » aujourd'hui : par défaut sur toute l'entreprise, comme les cartes de l'accueil.
  const who = params.qui === "absents" || params.qui === "teletravail" ? params.qui : null;
  const teamFilter = params.equipe === "toutes" || (who && !params.equipe) ? null : (teams.find((t) => t.id === params.equipe)?.id ?? user.teamId);
  const people = await db.user.findMany({
    where: { active: true, ...(teamFilter ? { teamId: teamFilter } : {}), OR: [{ endDate: null }, { endDate: { gte: first } }] },
    orderBy: [{ team: { name: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, jobTitle: true, team: { select: { name: true } } },
  });
  const requests = await db.leaveRequest.findMany({
    where: { userId: { in: people.map((p) => p.id) }, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, startDate: { lte: last }, endDate: { gte: first } },
    include: { type: true },
  });
  const canSee = (id: string) => scope === "ALL" || scope.includes(id);

  // Une case par personne et par jour. Le type d'absence n'est montré qu'à ceux qui ont le droit de le voir.
  type Cell = { color: string; label: string; pending: boolean; half: "MATIN" | "APRES_MIDI" | null; remote: boolean; when: string };
  const grid = new Map<string, Cell>();
  for (const r of requests) {
    const detail = canSee(r.userId);
    if (r.status === "EN_ATTENTE" && !detail) continue;
    const remote = r.type.counter === "TELETRAVAIL";
    for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) {
      grid.set(`${r.userId}|${ymd(d)}`, { color: detail || remote ? r.type.color : HIDDEN, label: detail ? r.type.name : remote ? "Télétravail" : "Absent·e", pending: r.status === "EN_ATTENTE", half: r.part === "JOURNEE" ? null : r.part, remote, when: formatRange(r.startDate, r.endDate, r.part) });
    }
  }
  const todayKey = ymd(now);
  const outToday = people.filter((p) => {
    const c = grid.get(`${p.id}|${todayKey}`);
    return c && !c.remote && !c.pending;
  });
  const remoteToday = people.filter((p) => grid.get(`${p.id}|${todayKey}`)?.remote);
  const legend = [...new Map(requests.filter((r) => canSee(r.userId) || r.type.counter === "TELETRAVAIL").map((r) => [r.type.name, r.type.color])).entries()];
  const shown = who === "absents" ? outToday : who === "teletravail" ? remoteToday : people;
  const query = (mois: string, equipe?: string, qui: string | null = who) => `/calendrier?mois=${mois}${(equipe ?? params.equipe ?? (who ? "toutes" : "")) ? `&equipe=${equipe ?? params.equipe ?? "toutes"}` : ""}${qui ? `&qui=${qui}` : ""}`;

  return (
    <>
      <PageHeader title="Calendrier d'équipe" subtitle={first.getUTCMonth() === now.getUTCMonth() && first.getUTCFullYear() === now.getUTCFullYear() ? `Aujourd'hui : ${outToday.length === 0 ? "tout le monde est là" : outToday.length === 1 ? "1 personne absente" : `${outToday.length} personnes absentes`}${remoteToday.length ? `, ${remoteToday.length} en télétravail` : ""}.` : undefined}>
        <Link href={query(month(-1))} scroll={false} className="flex size-10 items-center justify-center rounded-full border border-line bg-white hover:border-ink" aria-label="Mois précédent">
          ‹
        </Link>
        <div className="display w-44 text-center text-xl capitalize">
          {MONTHS[first.getUTCMonth()]} {first.getUTCFullYear()}
        </div>
        <Link href={query(month(1))} scroll={false} className="flex size-10 items-center justify-center rounded-full border border-line bg-white hover:border-ink" aria-label="Mois suivant">
          ›
        </Link>
      </PageHeader>

      <div className="rise mb-4 flex gap-2 overflow-x-auto pb-1" style={{ "--i": 1 } as React.CSSProperties}>
        {[{ id: "toutes", name: "Toute l'entreprise" }, ...teams].map((t) => {
          const active = t.id === "toutes" ? !teamFilter : t.id === teamFilter;
          return (
            <Link key={t.id} href={query(ymd(first).slice(0, 7), t.id)} scroll={false} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition-all ${active ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink"}`}>
              {t.name}
            </Link>
          );
        })}
      </div>

      <div className="rise mb-4 flex flex-wrap items-center gap-2 text-[13px]" style={{ "--i": 1 } as React.CSSProperties}>
        <span className="text-muted">Afficher :</span>
        {[
          { id: null, name: `Tout le monde (${people.length})` },
          { id: "absents", name: `Off aujourd'hui (${outToday.length})` },
          { id: "teletravail", name: `En télétravail aujourd'hui (${remoteToday.length})` },
        ].map((f) => (
          <Link key={f.name} href={query(f.id ? ymd(now).slice(0, 7) : ymd(first).slice(0, 7), undefined, f.id)} scroll={false} className={`rounded-full border px-3 py-1 font-semibold whitespace-nowrap transition-all ${who === f.id ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-muted hover:border-ink hover:text-ink"}`}>
            {f.name}
          </Link>
        ))}
      </div>

      <div key={ymd(first) + (teamFilter ?? "") + (who ?? "")} className="card rise overflow-x-auto" style={{ "--i": 2 } as React.CSSProperties}>
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[150px] bg-white px-4 py-3 text-left text-[11px] font-semibold tracking-wider text-muted uppercase md:min-w-[200px]">{shown.length} personne{shown.length > 1 ? "s" : ""}</th>
              {days.map((d) => {
                const key = ymd(d);
                const off = d.getUTCDay() === 0 || d.getUTCDay() === 6 || ctx.holidays.has(key);
                return (
                  <th key={key} title={ctx.holidayNames[key]} className={`min-w-[27px] px-0 py-2 text-center font-semibold ${off ? "bg-page text-gray-400" : "text-ink"}`}>
                    <div className="text-[10px] font-normal text-muted">{DOW[d.getUTCDay()]}</div>
                    <div className={`mx-auto flex size-6 items-center justify-center rounded-full text-[12px] ${key === todayKey ? "bg-accent text-ink" : ""} ${ctx.holidays.has(key) ? "text-accent" : ""}`}>{d.getUTCDate()}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((p, row) => (
              <tr key={p.id} className="group">
                <td className="sticky left-0 z-10 border-t border-line bg-white px-4 py-2 group-hover:bg-page">
                  {/* La RH et les admins ouvrent l'agenda de la personne d'un clic. */}
                  {hr && p.id !== user.id ? (
                    <Link href={`/rh/salaries/${p.id}/espace`} className="group/who flex items-center gap-2.5" title={`Voir l'agenda de ${p.name}`}>
                      <Avatar name={p.name} size={28} photo={photo(p.id)} />
                    <div className="min-w-0">
                      <div className={`truncate text-[13px] font-semibold ${hr ? "group-hover/who:text-brand group-hover/who:underline" : ""}`}>{p.name}</div>
                      {!teamFilter && <div className="truncate text-[11px] text-muted">{p.team?.name}</div>}
                    </div>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      <Avatar name={p.name} size={28} photo={photo(p.id)} />
                    <div className="min-w-0">
                      <div className={`truncate text-[13px] font-semibold ${hr ? "group-hover/who:text-brand group-hover/who:underline" : ""}`}>{p.name}</div>
                      {!teamFilter && <div className="truncate text-[11px] text-muted">{p.team?.name}</div>}
                    </div>
                    </div>
                  )}
                </td>
                {days.map((d, col) => {
                  const key = ymd(d);
                  const off = d.getUTCDay() === 0 || d.getUTCDay() === 6 || ctx.holidays.has(key);
                  const cell = off ? undefined : grid.get(`${p.id}|${key}`);
                  const before = cell && grid.get(`${p.id}|${ymd(addDays(d, -1))}`)?.label === cell.label && d.getUTCDay() !== 1;
                  const after = cell && grid.get(`${p.id}|${ymd(addDays(d, 1))}`)?.label === cell.label && d.getUTCDay() !== 5;
                  const lastWed = ctx.rules.lastWednesdayOff && isLastWednesday(d) && !off;
                  return (
                    <td key={key} className={`group/cell relative h-11 border-t border-line p-0 ${off ? "bg-page" : ""} ${key === todayKey ? "bg-accent/10" : ""}`} title={cell ? undefined : lastWed ? "Après-midi offerte" : ctx.holidayNames[key]}>
                      {cell && (
                        // Au survol : qui, quel type d'absence (si on a le droit de le voir) et sur quelles dates.
                        <div className={`pointer-events-none absolute z-20 hidden w-max max-w-[260px] rounded-xl bg-ink px-3 py-2 text-left text-[12px] leading-snug text-white shadow-xl group-hover/cell:block ${row < 2 ? "top-full mt-1" : "bottom-full mb-1"} ${col < 5 ? "left-0" : col > days.length - 6 ? "right-0" : "left-1/2 -translate-x-1/2"}`} role="tooltip">
                          <b className="block text-[13px]">{p.name}</b>
                          <span className="flex items-center gap-1.5">
                            <span className="size-2 shrink-0 rounded-full" style={{ background: cell.color }} />
                            {cell.label}
                            {cell.pending && " · en attente"}
                          </span>
                          <span className="block text-white/70 first-letter:uppercase">{cell.when}</span>
                        </div>
                      )}
                      {lastWed && !cell && <div className="hatch ml-[50%] h-full" />}
                      {cell && (
                        <div
                          className={`bar h-6 ${before ? "" : "ml-1 rounded-l-full"} ${after ? "" : "mr-1 rounded-r-full"} ${cell.half === "MATIN" ? "mr-[50%] !rounded-r-full" : ""} ${cell.half === "APRES_MIDI" ? "ml-[50%] !rounded-l-full" : ""}`}
                          style={{ "--i": row + col, background: cell.pending ? `repeating-linear-gradient(135deg, ${cell.color}66 0 5px, ${cell.color}26 5px 10px)` : cell.remote ? `${cell.color}55` : cell.color } as React.CSSProperties}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="p-8 text-center text-sm text-muted">{who === "absents" ? "Personne n'est absent aujourd'hui." : who === "teletravail" ? "Personne n'est en télétravail aujourd'hui." : "Personne dans cette équipe."}</p>}
      </div>

      <div className="rise mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted" style={{ "--i": 3 } as React.CSSProperties}>
        {legend.map(([name, color]) => (
          <span key={name} className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full" style={{ background: name === "Télétravail" ? `${color}55` : color }} />
            {name}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-5 rounded-full" style={{ background: HIDDEN }} />
          Absent·e (détail réservé au manager et à la RH)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="hatch h-2.5 w-5 rounded-full border border-line" />
          Après-midi offerte
        </span>
      </div>
    </>
  );
}
