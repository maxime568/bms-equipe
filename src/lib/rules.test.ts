import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_RULES as R, annualEntitlement, countDays, isLastWednesday, leaveBalances, remoteEntitlement, sickAccrued, utc, type Person } from "./rules";

const none = new Set<string>();
const cdi = (start: Date | null, end: Date | null = null): Person => ({ policy: "STANDARD", startDate: start, endDate: end });

test("une semaine complète compte 5 jours, le week-end ne compte pas", () => {
  assert.equal(countDays(utc(2027, 0, 4), utc(2027, 0, 10), "JOURNEE", none, R), 5);
});

test("un jour férié dans la période n'est pas décompté", () => {
  assert.equal(countDays(utc(2027, 0, 18), utc(2027, 0, 22), "JOURNEE", new Set(["2027-01-22"]), R), 4);
});

test("le dernier mercredi du mois ne compte qu'une demi-journée", () => {
  assert.equal(isLastWednesday(utc(2027, 0, 27)), true);
  assert.equal(isLastWednesday(utc(2027, 0, 20)), false);
  assert.equal(countDays(utc(2027, 0, 25), utc(2027, 0, 29), "JOURNEE", none, R), 4.5);
  assert.equal(countDays(utc(2027, 0, 27), utc(2027, 0, 27), "APRES_MIDI", none, R), 0);
  assert.equal(countDays(utc(2027, 0, 27), utc(2027, 0, 27), "MATIN", none, R), 0.5);
  assert.equal(countDays(utc(2027, 0, 25), utc(2027, 0, 29), "JOURNEE", none, { ...R, lastWednesdayOff: false }), 5);
});

test("une demi-journée compte 0,5, et rien un samedi", () => {
  assert.equal(countDays(utc(2027, 0, 5), utc(2027, 0, 5), "MATIN", none, R), 0.5);
  assert.equal(countDays(utc(2027, 0, 9), utc(2027, 0, 9), "MATIN", none, R), 0);
});

test("une absence à cheval sur deux années est imputée à chaque année", () => {
  const holidays = new Set(["2027-01-01"]);
  const start = utc(2026, 11, 21);
  const end = utc(2027, 0, 8);
  assert.equal(countDays(start, end, "JOURNEE", holidays, { ...R, lastWednesdayOff: false }, 2026), 9);
  assert.equal(countDays(start, end, "JOURNEE", holidays, { ...R, lastWednesdayOff: false }, 2027), 5);
});

test("droit annuel : 22 jours, au prorata l'année d'arrivée (valeurs relevées dans Factorial)", () => {
  assert.equal(annualEntitlement(cdi(utc(2024, 2, 1)), 2026, R), 22);
  assert.equal(annualEntitlement(cdi(utc(2026, 6, 6)), 2026, R), 11);
  assert.equal(annualEntitlement(cdi(utc(2026, 0, 26)), 2026, R), 20.5);
  assert.equal(annualEntitlement(cdi(utc(2026, 9, 19)), 2026, R), 4.5);
  assert.equal(annualEntitlement(cdi(utc(2026, 11, 1)), 2026, R), 2);
  assert.equal(annualEntitlement(cdi(utc(2027, 1, 1)), 2026, R), 0);
});

test("fin de contrat : congés et télétravail recalculés au prorata", () => {
  const leaver = cdi(utc(2022, 0, 1), utc(2027, 5, 30));
  assert.equal(annualEntitlement(leaver, 2027, R), 11);
  assert.equal(remoteEntitlement(leaver, 2027, R), 5);
  assert.equal(annualEntitlement(leaver, 2028, R), 0);
});

test("direction : illimité ; stagiaire : 1 jour par mois", () => {
  assert.equal(annualEntitlement({ policy: "DIRECTION", startDate: null, endDate: null }, 2027, R), null);
  assert.equal(annualEntitlement({ policy: "STAGIAIRE", startDate: utc(2027, 0, 1), endDate: utc(2027, 5, 30) }, 2027, R), 6);
});

test("report : le reste passe sur l'année suivante, 5 jours au plus, jamais de report négatif", () => {
  const person = cdi(utc(2020, 0, 1));
  const [y26, y27, y28] = leaveBalances(person, [{ year: 2026, taken: 14, credits: 0, carriedOverride: 3 }, { year: 2027, taken: 25, credits: 1 }, { year: 2028, taken: 0, credits: 0 }], R);
  assert.equal(y26.available, 11);
  assert.equal(y27.carried, 5);
  assert.equal(y27.available, 3);
  assert.equal(y28.carried, 3);
  const [, next] = leaveBalances(person, [{ year: 2026, taken: 24, credits: 0 }, { year: 2027, taken: 0, credits: 0 }], R);
  assert.equal(next.carried, 0);
});

test("maladie : rien avant 6 mois, 1 jour par mois ensuite, puis 15 jours par an qui se cumulent", () => {
  const person = cdi(utc(2025, 0, 15));
  assert.equal(sickAccrued(person, utc(2025, 5, 30), R), 0);
  assert.equal(sickAccrued(person, utc(2025, 6, 15), R), 0);
  assert.equal(sickAccrued(person, utc(2025, 8, 20), R), 2);
  assert.equal(sickAccrued(person, utc(2026, 0, 15), R), 21);
  assert.equal(sickAccrued(person, utc(2027, 0, 14), R), 21);
  assert.equal(sickAccrued(person, utc(2027, 0, 15), R), 36);
});
