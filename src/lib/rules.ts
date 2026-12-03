/**
 * Règles de congés de BMS, sans accès à la base : tout ce fichier se teste tel quel.
 * Les dates sont des jours entiers, portés par des objets Date à minuit UTC.
 */

export type Rules = {
  /** Jours de congé par année civile. */
  annualDays: number;
  /** Jours non pris reportés sur l'année suivante, au plus. */
  carryOverMax: number;
  /** Jours de télétravail par année civile. */
  remoteDays: number;
  /** Jours de maladie payés par période de 12 mois, après un an. */
  sickDays: number;
  /** Jours de congé par mois pour un stagiaire. */
  internDaysPerMonth: number;
  /** Après-midi offerte le dernier mercredi de chaque mois. */
  lastWednesdayOff: boolean;
  /** Première année gérée par l'outil : les reports de cette année viennent de la reprise Factorial. */
  firstYear: number;
};

export const DEFAULT_RULES: Rules = {
  annualDays: 22,
  carryOverMax: 5,
  remoteDays: 10,
  sickDays: 15,
  internDaysPerMonth: 1,
  lastWednesdayOff: true,
  firstYear: 2026,
};

export type Part = "JOURNEE" | "MATIN" | "APRES_MIDI";
export type PolicyName = "STANDARD" | "STAGIAIRE" | "DIRECTION";
export type Person = { policy: PolicyName; startDate: Date | null; endDate: Date | null };

const DAY = 86_400_000;

export const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
export const addDays = (date: Date, n: number) => new Date(date.getTime() + n * DAY);
export const ymd = (date: Date) => date.toISOString().slice(0, 10);
export const today = () => {
  // Maurice est à UTC+4 : le « jour courant » est celui de l'île, pas celui du serveur.
  const now = new Date(Date.now() + 4 * 3_600_000);
  return utc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
};

export function parseYmd(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || ymd(date) !== value ? null : date;
}

export const roundHalf = (x: number) => Math.round(x * 2) / 2;

export function isLastWednesday(date: Date) {
  return date.getUTCDay() === 3 && addDays(date, 7).getUTCMonth() !== date.getUTCMonth();
}

/** Ce que « pèse » un jour : 0 (week-end, férié), 0,5 (dernier mercredi du mois, après-midi offerte) ou 1. */
export function dayWeight(date: Date, holidays: ReadonlySet<string>, rules: Rules) {
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6 || holidays.has(ymd(date))) return 0;
  return rules.lastWednesdayOff && isLastWednesday(date) ? 0.5 : 1;
}

/**
 * Jours décomptés pour une absence, bornes comprises. `year` limite le calcul à une année civile
 * (une absence à cheval sur deux années est imputée jour par jour).
 */
export function countDays(start: Date, end: Date, part: Part, holidays: ReadonlySet<string>, rules: Rules, year?: number) {
  if (end < start) return 0;
  if (part !== "JOURNEE") {
    if (year !== undefined && start.getUTCFullYear() !== year) return 0;
    const weight = dayWeight(start, holidays, rules);
    if (weight === 1) return 0.5;
    // Dernier mercredi du mois : le matin compte, l'après-midi est déjà offerte.
    return weight === 0.5 && part === "MATIN" ? 0.5 : 0;
  }
  let total = 0;
  for (let day = start; day <= end; day = addDays(day, 1)) {
    if (year !== undefined && day.getUTCFullYear() !== year) continue;
    total += dayWeight(day, holidays, rules);
  }
  return total;
}

const daysInYear = (year: number) => (utc(year + 1, 0, 1).getTime() - utc(year, 0, 1).getTime()) / DAY;

/** Part de l'année civile pendant laquelle la personne est dans l'entreprise (0 à 1). */
export function presenceRatio(person: Person, year: number) {
  const from = person.startDate && person.startDate > utc(year, 0, 1) ? person.startDate : utc(year, 0, 1);
  const to = person.endDate && person.endDate < utc(year, 11, 31) ? person.endDate : utc(year, 11, 31);
  if (to < from) return 0;
  return ((to.getTime() - from.getTime()) / DAY + 1) / daysInYear(year);
}

/** Droit à congés de l'année, au prorata des dates d'entrée et de sortie. `null` : illimité (direction). */
export function annualEntitlement(person: Person, year: number, rules: Rules): number | null {
  if (person.policy === "DIRECTION") return null;
  const ratio = presenceRatio(person, year);
  if (person.policy === "STAGIAIRE") return roundHalf(ratio * 12 * rules.internDaysPerMonth);
  return ratio === 1 ? rules.annualDays : roundHalf(ratio * rules.annualDays);
}

/** Jours de télétravail de l'année, au même prorata. `null` : illimité. */
export function remoteEntitlement(person: Person, year: number, rules: Rules): number | null {
  if (person.policy === "DIRECTION") return null;
  const ratio = presenceRatio(person, year);
  return ratio === 1 ? rules.remoteDays : roundHalf(ratio * rules.remoteDays);
}

/** Mois entiers écoulés entre deux dates. */
export function fullMonths(from: Date, to: Date) {
  if (to < from) return 0;
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

/**
 * Jours de maladie acquis depuis l'entrée (contrat BMS, art. 8, et Workers' Rights Act, art. 46) :
 * rien pendant 6 mois, puis 1 jour par mois jusqu'au 12e mois, puis le droit annuel crédité
 * au début de chaque période de 12 mois. Les jours non pris se cumulent sans plafond.
 */
export function sickAccrued(person: Person, at: Date, rules: Rules) {
  if (person.policy === "DIRECTION" || !person.startDate) return 0;
  const until = person.endDate && person.endDate < at ? person.endDate : at;
  const months = fullMonths(person.startDate, until);
  if (months < 6) return 0;
  if (months < 12) return months - 6;
  return 6 + rules.sickDays * Math.floor(months / 12);
}

export type YearInput = {
  year: number;
  /** Jours de congé pris ou posés (validés et en attente) dans l'année. */
  taken: number;
  /** Jours ajoutés ou retirés : fériés travaillés, ajustements RH. */
  credits: number;
  /** Report imposé (repris de Factorial ou corrigé par la RH), sinon calculé. */
  carriedOverride?: number;
};

export type YearBalance = { year: number; entitlement: number | null; carried: number; credits: number; taken: number; available: number | null };

/** Soldes de congés année après année : le reste d'une année passe sur la suivante, dans la limite du plafond. */
export function leaveBalances(person: Person, years: YearInput[], rules: Rules): YearBalance[] {
  const out: YearBalance[] = [];
  let previous: YearBalance | null = null;
  for (const input of [...years].sort((a, b) => a.year - b.year)) {
    const entitlement = annualEntitlement(person, input.year, rules);
    const computed: number = previous && previous.available !== null ? Math.min(rules.carryOverMax, Math.max(0, previous.available)) : 0;
    const carried: number = entitlement === null ? 0 : (input.carriedOverride ?? (input.year <= rules.firstYear ? 0 : computed));
    const balance: YearBalance = {
      year: input.year,
      entitlement,
      carried,
      credits: input.credits,
      taken: input.taken,
      available: entitlement === null ? null : entitlement + carried + input.credits - input.taken,
    };
    out.push(balance);
    previous = balance;
  }
  return out;
}

export const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

export function formatDate(date: Date, withYear = true) {
  const day = date.getUTCDate();
  return `${day === 1 ? "1er" : day} ${MONTHS[date.getUTCMonth()]}${withYear ? ` ${date.getUTCFullYear()}` : ""}`;
}

export function formatRange(start: Date, end: Date, part: Part = "JOURNEE") {
  if (ymd(start) === ymd(end)) {
    const suffix = part === "MATIN" ? " (matin)" : part === "APRES_MIDI" ? " (après-midi)" : "";
    return `${WEEKDAYS[start.getUTCDay()]} ${formatDate(start)}${suffix}`;
  }
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  return `du ${formatDate(start, !sameYear)} au ${formatDate(end)}`;
}

/** 1 → « 1 jour », 0,5 → « 0,5 jour », 3 → « 3 jours ». */
export function formatDays(n: number) {
  const text = (Math.round(n * 2) / 2).toLocaleString("fr-FR");
  return `${text} ${Math.abs(n) >= 2 ? "jours" : "jour"}`;
}

/** Intitulé de poste sans le niveau que Factorial colle derrière (« , Général », « , - »). */
export function cleanTitle(title: string | null | undefined) {
  return (title ?? "").replace(/\s*,\s*(Général|General|[-–—])?\s*$/i, "").trim();
}
