import Link from "next/link";
import { db } from "@/lib/db";
import { MONTHS, addDays, today, utc, type Rules } from "@/lib/rules";
import { daysWithin } from "@/lib/stats";
import { fr } from "./ui";

const MEASURES = [
  { counter: "CONGES", label: "Congés", unit: "jours de congé", color: "#0fa89b" },
  { counter: "MALADIE", label: "Arrêts maladie", unit: "jours d'arrêt maladie", color: "#ff9838" },
  { counter: "TELETRAVAIL", label: "Télétravail", unit: "jours de télétravail", color: "#7c5cd6" },
] as const;
type Counter = (typeof MEASURES)[number]["counter"];
const SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const zero = () => ({ CONGES: 0, MALADIE: 0, TELETRAVAIL: 0 }) as Record<Counter, number>;

/** Colonnes par mois d'une seule mesure. La valeur de chaque mois se lit au survol, au clavier et dans le tableau. */
function MonthlyColumns({ label, unit, color, values, previous, year }: { label: string; unit: string; color: string; values: number[]; previous: number[]; year: number }) {
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  const total = values.reduce((s, v) => s + v, 0);
  const before = previous.reduce((s, v) => s + v, 0);
  return (
    <section className="card rise p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold">{label}</h3>
        <span className="text-[12px] text-muted">par mois, en jours</span>
      </div>
      <div className="display mt-1 text-[30px] leading-none">{fr(total)}</div>
      <div className="mt-1 text-[12px] text-muted">
        {unit} en {year}
        {before > 0 && ` · ${fr(before)} en ${year - 1}`}
      </div>
      <div className="mt-6 flex h-32 items-end gap-[3px] border-b border-line" role="img" aria-label={`${label} par mois en ${year} : ${values.map((v, m) => `${MONTHS[m]} ${fr(v)}`).join(", ")}`}>
        {values.map((v, m) => (
          <div key={m} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center outline-none">
            <div className="w-full max-w-[22px] rounded-t-[4px] transition-opacity group-hover:opacity-80 group-focus:opacity-80" style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 3 : 0, background: color }} />
            {m === peak && v > 0 && <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[11px] font-bold text-ink group-hover:hidden group-focus:hidden" style={{ bottom: `calc(${(v / max) * 100}% + 3px)` }}>{fr(v)}</span>}
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-xl bg-ink px-2.5 py-1.5 text-center text-[12px] whitespace-nowrap text-white shadow-lg group-hover:block group-focus:block">
              <b>{fr(v)} j</b> · {MONTHS[m]}
              {previous[m] > 0 && <span className="block text-white/65">{fr(previous[m])} j en {year - 1}</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-center text-[10px] text-muted">
        {MONTHS.map((name) => (
          <span key={name} className="flex-1 uppercase">
            {name[0]}
          </span>
        ))}
      </div>
    </section>
  );
}

/** Statistiques de l'année pour la RH : congés, arrêts maladie et télétravail, mois par mois et équipe par équipe. */
export async function HrStats({ year, holidays, rules }: { year: number; holidays: ReadonlySet<string>; rules: Rules }) {
  const from = utc(year - 1, 0, 1);
  const to = utc(year, 11, 31);
  const [absences, people] = await Promise.all([
    db.leaveRequest.findMany({
      where: { status: "APPROUVEE", startDate: { lte: to }, endDate: { gte: from }, type: { counter: { in: ["CONGES", "MALADIE", "TELETRAVAIL"] } } },
      select: { startDate: true, endDate: true, part: true, days: true, type: { select: { counter: true } }, user: { select: { team: { select: { name: true } } } } },
    }),
    // Effectif de l'année : les personnes présentes au moins un jour.
    db.user.findMany({ where: { AND: [{ OR: [{ startDate: null }, { startDate: { lte: to } }] }, { OR: [{ endDate: { gte: utc(year, 0, 1) } }, { endDate: null, active: true }] }] }, select: { team: { select: { name: true } } } }),
  ]);

  const months = (y: number) => Array.from({ length: 12 }, (_, m) => ({ first: utc(y, m, 1), last: addDays(utc(y, m + 1, 1), -1) }));
  const byMonth = (y: number) => {
    const out = Object.fromEntries(MEASURES.map((k) => [k.counter, Array<number>(12).fill(0)])) as Record<Counter, number[]>;
    for (const a of absences) months(y).forEach(({ first, last }, m) => (out[a.type.counter as Counter][m] += daysWithin(a, first, last, holidays, rules)));
    return out;
  };
  const current = byMonth(year);
  const previous = byMonth(year - 1);

  const teams = new Map<string, { people: number; days: Record<Counter, number> }>();
  const team = (name?: string | null) => {
    const key = name || "Sans équipe";
    if (!teams.has(key)) teams.set(key, { people: 0, days: zero() });
    return teams.get(key)!;
  };
  for (const p of people) team(p.team?.name).people++;
  for (const a of absences) team(a.user.team?.name).days[a.type.counter as Counter] += daysWithin(a, utc(year, 0, 1), to, holidays, rules);
  const rows = [...teams].sort(([a], [b]) => a.localeCompare(b, "fr"));
  const total = (counter: Counter) => current[counter].reduce((s, v) => s + v, 0);
  const perHead = (days: number, heads: number) => (heads ? (days / heads).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "–");

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <Link href={`/rh?vue=stats&annee=${year - 1}`} scroll={false} className="btn-secondary btn-sm">
            ‹ {year - 1}
          </Link>
          <b className="px-2 text-base">{year}</b>
          {year < today().getUTCFullYear() + 1 && (
            <Link href={`/rh?vue=stats&annee=${year + 1}`} scroll={false} className="btn-secondary btn-sm">
              {year + 1} ›
            </Link>
          )}
        </div>
        <p className="text-[13px] text-muted">
          Absences validées seulement · effectif de l'année : {people.length} · arrêts maladie : {perHead(total("MALADIE"), people.length)} j par personne
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {MEASURES.map((k) => (
          <MonthlyColumns key={k.counter} label={k.label} unit={k.unit} color={k.color} values={current[k.counter]} previous={previous[k.counter]} year={year} />
        ))}
      </div>

      <section className="card rise mt-6 overflow-hidden">
        <h3 className="h2 px-5 pt-5 pb-3">Par équipe</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-y border-line bg-page">
              <tr>
                <th className="th pl-5">Équipe</th>
                <th className="th !text-right">Effectif</th>
                {MEASURES.map((k) => (
                  <th key={k.counter} className="th !text-right">
                    {k.label}
                  </th>
                ))}
                <th className="th !text-right pr-5">Maladie par personne</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(([name, t]) => (
                <tr key={name}>
                  <td className="td pl-5 font-semibold">{name}</td>
                  <td className="td text-right">{t.people}</td>
                  {MEASURES.map((k) => (
                    <td key={k.counter} className="td text-right">
                      {fr(t.days[k.counter])}
                    </td>
                  ))}
                  <td className="td pr-5 text-right">{perHead(t.days.MALADIE, t.people)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card rise mt-6 overflow-hidden">
        <h3 className="h2 px-5 pt-5 pb-3">Détail par mois</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="border-y border-line bg-page">
              <tr>
                <th className="th pl-5">Jours</th>
                {SHORT.map((m) => (
                  <th key={m} className="th !text-right">
                    {m}
                  </th>
                ))}
                <th className="th !text-right pr-5">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MEASURES.map((k) => (
                <tr key={k.counter}>
                  <td className="td pl-5 font-semibold whitespace-nowrap">
                    <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: k.color }} />
                    {k.label}
                  </td>
                  {current[k.counter].map((v, m) => (
                    <td key={m} className="td text-right">
                      {v ? fr(v) : <span className="text-gray-300">–</span>}
                    </td>
                  ))}
                  <td className="td pr-5 text-right font-bold">{fr(total(k.counter))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
