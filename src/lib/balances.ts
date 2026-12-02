import type { Counter, Policy, Prisma } from "@prisma/client";
import { db } from "./db";
import { leaveBalances, remoteEntitlement, sickAccrued, today, type Person, type Rules } from "./rules";

export type UserLite = { id: string; policy: Policy; startDate: Date | null; endDate: Date | null };

export type Summary = {
  year: number;
  /** Direction : pas de compteur. */
  unlimited: boolean;
  leave: { entitlement: number; carried: number; credits: number; taken: number; pending: number; available: number };
  remote: { quota: number; taken: number; pending: number; left: number };
  /** Banque de jours maladie depuis l'entrée. Visible par la RH seulement. */
  sick: { accrued: number; taken: number; left: number };
};

type Bucket = { approved: number; pending: number };
const empty = (): Bucket => ({ approved: 0, pending: 0 });

/** Soldes de congés, de télétravail et de maladie d'un groupe de salariés pour une année. */
export async function summaries(users: UserLite[], year: number, rules: Rules, client: Prisma.TransactionClient = db): Promise<Map<string, Summary>> {
  const ids = users.map((u) => u.id);
  const [requests, credits] = await Promise.all([
    client.leaveRequest.findMany({
      where: { userId: { in: ids }, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, type: { counter: { not: "AUCUN" } } },
      select: { userId: true, startDate: true, endDate: true, days: true, daysFirstYear: true, status: true, type: { select: { counter: true } } },
    }),
    client.credit.findMany({ where: { userId: { in: ids }, status: "APPROUVEE" }, select: { userId: true, counter: true, kind: true, year: true, days: true } }),
  ]);

  // Jours par salarié, par compteur et par année.
  const used = new Map<string, Bucket>();
  const slot = (userId: string, counter: Counter, y: number | "ALL") => {
    const key = `${userId}|${counter}|${y}`;
    let bucket = used.get(key);
    if (!bucket) used.set(key, (bucket = empty()));
    return bucket;
  };
  for (const r of requests) {
    const first = Number(r.daysFirstYear);
    const rest = Number(r.days) - first;
    const field = r.status === "APPROUVEE" ? "approved" : "pending";
    slot(r.userId, r.type.counter, r.startDate.getUTCFullYear())[field] += first;
    if (rest > 0) slot(r.userId, r.type.counter, r.endDate.getUTCFullYear())[field] += rest;
    slot(r.userId, r.type.counter, "ALL")[field] += Number(r.days);
  }

  const out = new Map<string, Summary>();
  const firstYear = Math.min(rules.firstYear, year);
  for (const user of users) {
    const person: Person = { policy: user.policy, startDate: user.startDate, endDate: user.endDate };
    const mine = credits.filter((c) => c.userId === user.id);
    const years = [];
    for (let y = firstYear; y <= year; y++) {
      const bucket = slot(user.id, "CONGES", y);
      const report = mine.filter((c) => c.counter === "CONGES" && c.kind === "REPORT" && c.year === y);
      years.push({
        year: y,
        taken: bucket.approved + bucket.pending,
        credits: mine.filter((c) => c.counter === "CONGES" && c.kind !== "REPORT" && c.year === y).reduce((s, c) => s + Number(c.days), 0),
        carriedOverride: report.length ? report.reduce((s, c) => s + Number(c.days), 0) : undefined,
      });
    }
    const current = leaveBalances(person, years, rules).at(-1)!;
    const leaveBucket = slot(user.id, "CONGES", year);
    const remoteBucket = slot(user.id, "TELETRAVAIL", year);
    const remoteQuota = remoteEntitlement(person, year, rules);
    const sickBucket = slot(user.id, "MALADIE", "ALL");
    const sickCredits = mine.filter((c) => c.counter === "MALADIE").reduce((s, c) => s + Number(c.days), 0);
    const accrued = sickAccrued(person, today(), rules) + sickCredits;
    out.set(user.id, {
      year,
      unlimited: current.entitlement === null,
      leave: {
        entitlement: current.entitlement ?? 0,
        carried: current.carried,
        credits: current.credits,
        taken: leaveBucket.approved,
        pending: leaveBucket.pending,
        available: current.available ?? 0,
      },
      remote: { quota: remoteQuota ?? 0, taken: remoteBucket.approved, pending: remoteBucket.pending, left: (remoteQuota ?? 0) - remoteBucket.approved - remoteBucket.pending },
      sick: { accrued, taken: sickBucket.approved, left: accrued - sickBucket.approved },
    });
  }
  return out;
}

export async function summaryFor(user: UserLite, year: number, rules: Rules) {
  return (await summaries([user], year, rules)).get(user.id)!;
}
