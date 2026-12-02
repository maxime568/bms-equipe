import { MONTHS, addDays, isLastWednesday, utc, ymd } from "@/lib/rules";

export type DayMark = { color: string; label: string; pending: boolean; half: boolean };

const DOW = ["l", "m", "m", "j", "v", "s", "d"];

/** Les douze mois de l'année, avec les absences de la personne, les jours fériés et les après-midi offertes. */
export function YearCalendar({ year, marks, holidays, today, lastWednesdayOff }: { year: number; marks: Record<string, DayMark>; holidays: Record<string, string>; today: string; lastWednesdayOff: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
      {MONTHS.map((name, m) => {
        const first = utc(year, m, 1);
        const cells: (Date | null)[] = Array.from({ length: (first.getUTCDay() + 6) % 7 }, () => null);
        for (let d = first; d.getUTCMonth() === m; d = addDays(d, 1)) cells.push(d);
        return (
          <div key={name} className="rise" style={{ "--i": m + 3 } as React.CSSProperties}>
            <div className="display mb-1.5 text-[15px] capitalize">{name}</div>
            <div className="grid grid-cols-7 gap-px text-center">
              {DOW.map((d, i) => (
                <div key={i} className="text-[10px] text-muted">
                  {d}
                </div>
              ))}
              {cells.map((date, i) => {
                if (!date) return <div key={i} />;
                const key = ymd(date);
                const mark = marks[key];
                const holiday = holidays[key];
                const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
                const lastWed = lastWednesdayOff && isLastWednesday(date) && !holiday;
                const title = [mark ? `${mark.label}${mark.pending ? " (en attente)" : ""}` : "", holiday ?? "", lastWed ? "Après-midi offerte" : ""].filter(Boolean).join(" · ") || undefined;
                const style: React.CSSProperties = mark
                  ? weekend || holiday
                    ? { background: `${mark.color}26`, color: "var(--color-muted)" }
                    : mark.pending
                    ? { boxShadow: `inset 0 0 0 2px ${mark.color}`, color: "var(--color-ink)" }
                    : mark.half
                      ? { background: `linear-gradient(135deg, ${mark.color} 50%, ${mark.color}33 50%)`, color: "#fff" }
                      : { background: mark.color, color: "#fff" }
                  : {};
                return (
                  <div key={key} title={title} className={`day font-semibold ${mark ? "" : holiday ? "bg-accent/20 text-ink" : weekend ? "text-gray-300" : "text-ink/80"} ${lastWed && !mark ? "hatch" : ""} ${key === today ? "ring-2 ring-accent ring-offset-1" : ""}`} style={style}>
                    {date.getUTCDate()}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
