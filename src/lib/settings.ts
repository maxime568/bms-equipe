import { db } from "./db";
import { DEFAULT_RULES, ymd, type Rules } from "./rules";

/** Réglages modifiables dans l'administration, avec leur valeur par défaut. */
export const SETTING_DEFAULTS = {
  annualDays: String(DEFAULT_RULES.annualDays),
  carryOverMax: String(DEFAULT_RULES.carryOverMax),
  remoteDays: String(DEFAULT_RULES.remoteDays),
  sickDays: String(DEFAULT_RULES.sickDays),
  internDaysPerMonth: String(DEFAULT_RULES.internDaysPerMonth),
  lastWednesdayOff: "1",
  firstYear: String(DEFAULT_RULES.firstYear),
  /** Certificat médical demandé au-delà de ce nombre de jours d'arrêt. */
  sickCertificateAfter: "3",
  /** Envoi réel des e-mails. Tant que ce réglage vaut 0, les messages sont seulement enregistrés. */
  mailEnabled: "0",
  /** Ouverture de l'outil aux salariés. Tant que ce réglage vaut 0, seuls les administrateurs peuvent se connecter. */
  accessOpen: "0",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSettings(): Promise<Record<SettingKey, string>> {
  const rows = await db.setting.findMany();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...SETTING_DEFAULTS, ...stored } as Record<SettingKey, string>;
}

const num = (value: string, fallback: number) => {
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export function toRules(s: Record<SettingKey, string>): Rules {
  return {
    annualDays: num(s.annualDays, DEFAULT_RULES.annualDays),
    carryOverMax: num(s.carryOverMax, DEFAULT_RULES.carryOverMax),
    remoteDays: num(s.remoteDays, DEFAULT_RULES.remoteDays),
    sickDays: num(s.sickDays, DEFAULT_RULES.sickDays),
    internDaysPerMonth: num(s.internDaysPerMonth, DEFAULT_RULES.internDaysPerMonth),
    lastWednesdayOff: s.lastWednesdayOff === "1",
    firstYear: Math.round(num(s.firstYear, DEFAULT_RULES.firstYear)),
  };
}

/** Règles et jours fériés : tout ce qu'il faut pour décompter une absence. */
export async function loadContext() {
  const [settings, holidays] = await Promise.all([getSettings(), db.holiday.findMany({ orderBy: { date: "asc" } })]);
  return {
    settings,
    rules: toRules(settings),
    holidays: new Set(holidays.map((h) => ymd(h.date))),
    holidayNames: Object.fromEntries(holidays.map((h) => [ymd(h.date), h.name])) as Record<string, string>,
  };
}
