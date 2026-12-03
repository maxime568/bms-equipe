import { MONTHS, addDays, isLastWednesday, utc, ymd } from "@/lib/rules";

export type DayMark = { color: string; label: string; pending: boolean; half: boolean; afternoon?: boolean };

const DOW = ["lu", "ma", "me", "je", "ve", "sa", "di"];

/** Deux jours voisins appartiennent à la même bande s'ils portent la même absence, dans le même état. */
const joins = (a?: DayMark, b?: DayMark) => Boolean(a && b && !a.half && !b.half && a.label === b.label && a.pending === b.pending);

/**
 * Les douze mois de l'année. Une absence de plusieurs jours se lit comme une seule bande continue,
 * plus claire sur les week-ends et les jours fériés qu'elle traverse (ils ne sont pas décomptés).
 */
export function YearCalendar({ year, marks, holidays, today, lastWednesdayOff }: { year: number; marks: Record<string, DayMark>; holidays: Record<string, string>; today: string; lastWednesdayOff: boolean }) {
  return (
    <div className="@container">
    <div className="grid grid-cols-2 gap-x-6 gap-y-7 @md:grid-cols-3 @xl:grid-cols-4 @5xl:grid-cols-6">
      {MONTHS.map((name, m) => {
        const first = utc(year, m, 1);
        const cells: (Date | null)[] = Array.from({ length: (first.getUTCDay() + 6) % 7 }, () => null);
        for (let d = first; d.getUTCMonth() === m; d = addDays(d, 1)) cells.push(d);
        return (
          <div key={name} className="rise" style={{ "--i": m + 3 } as React.CSSProperties}>
            <div className="display mb-2 text-[15px] capitalize">{name}</div>
            <div className="grid grid-cols-7 gap-y-0.5 text-center">
              {DOW.map((d, i) => (
                <div key={i} className={`pb-1 text-[10px] font-medium ${i > 4 ? "text-gray-300" : "text-muted"}`}>
                  {d}
                </div>
              ))}
              {cells.map((date, i) => {
                if (!date) return <div key={i} />;
                const key = ymd(date);
                const mark = marks[key];
                const holiday = holidays[key];
                const column = i % 7;
                const weekend = column > 4;
                const lastWed = lastWednesdayOff && isLastWednesday(date) && !holiday;
                const title = [mark ? `${mark.label}${mark.half ? (mark.afternoon ? " (après-midi)" : " (matin)") : ""}${mark.pending ? " · en attente" : ""}` : "", holiday ?? "", lastWed ? "Après-midi offerte" : ""].filter(Boolean).join(" · ") || undefined;

                // La bande ne se prolonge que dans la même semaine : elle s'arrondit en début et en fin de ligne.
                const previous = column > 0 && cells[i - 1] ? marks[ymd(cells[i - 1]!)] : undefined;
                const next = column < 6 && cells[i + 1] ? marks[ymd(cells[i + 1]!)] : undefined;
                const left = joins(previous, mark);
                const right = joins(mark, next);
                const idle = weekend || Boolean(holiday);
                const soft = mark ? `${mark.color}2e` : "";
                const band: React.CSSProperties | null = !mark
                  ? null
                  : mark.half
                    ? { background: `linear-gradient(90deg, ${mark.afternoon ? soft : mark.color} 50%, ${mark.afternoon ? mark.color : soft} 50%)` }
                    : mark.pending
                      ? { background: `${mark.color}1f`, borderColor: mark.color, borderStyle: "dashed", borderTopWidth: 1.5, borderBottomWidth: 1.5, borderLeftWidth: left ? 0 : 1.5, borderRightWidth: right ? 0 : 1.5 }
                      : { background: idle ? soft : mark.color };
                const solid = mark && !mark.pending && !mark.half && !idle;
                return (
                  <div key={key} title={title} className="relative flex h-7 items-center justify-center text-[12px] font-semibold">
                    {band && <span className={`absolute inset-y-[2px] ${left ? "left-0" : "left-[2px] rounded-l-[9px]"} ${right ? "right-0" : "right-[2px] rounded-r-[9px]"}`} style={band} />}
                    <span
                      className={`relative flex size-6 items-center justify-center rounded-full ${solid ? "text-white" : holiday ? "bg-[#ffe1c2] text-ink" : mark ? (idle && !mark.half ? "text-muted" : "text-ink") : weekend ? "text-gray-300" : "text-ink/80"} ${key === today ? "ring-2 ring-accent" : ""}`}
                    >
                      {date.getUTCDate()}
                    </span>
                    {lastWed && !mark && <span className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-brand/35" />}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
    </div>
  );
}
