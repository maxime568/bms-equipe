import type { DayPart } from "@prisma/client";
import { countDays, roundHalf, type Rules } from "./rules";

type Absence = { startDate: Date; endDate: Date; part: DayPart; days: unknown };

/**
 * Part des jours d'une absence qui tombe dans une période (un mois, par exemple).
 * Le total reste celui qui a été décompté à la demande (ou repris de Factorial) : il est réparti
 * au prorata des jours travaillés de chaque période, pour que la somme des mois retombe sur ce total.
 */
export function daysWithin(absence: Absence, from: Date, to: Date, holidays: ReadonlySet<string>, rules: Rules) {
  const total = Number(absence.days);
  if (absence.endDate < from || absence.startDate > to) return 0;
  if (absence.startDate >= from && absence.endDate <= to) return total;
  const whole = countDays(absence.startDate, absence.endDate, absence.part, holidays, rules);
  if (whole <= 0) return 0;
  const start = absence.startDate > from ? absence.startDate : from;
  const end = absence.endDate < to ? absence.endDate : to;
  return roundHalf((total * countDays(start, end, absence.part, holidays, rules)) / whole);
}
