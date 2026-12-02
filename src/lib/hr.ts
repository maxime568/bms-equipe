import { db } from "./db";
import { summaries, type Summary } from "./balances";
import type { Rules } from "./rules";

export type HrRow = {
  id: string;
  name: string;
  email: string;
  team: string;
  manager: string;
  policy: string;
  wraCovered: boolean;
  startDate: Date | null;
  endDate: Date | null;
  summary: Summary;
  /** Fin d'année : ce qui passe sur l'année suivante, et ce qui dépasse le plafond. */
  carry: number;
  surplus: number;
};

/** Soldes de tous les salariés pour une année, avec la projection de fin d'année. */
export async function hrRows(year: number, rules: Rules): Promise<HrRow[]> {
  const users = await db.user.findMany({ where: { OR: [{ active: true }, { endDate: { gte: new Date(Date.UTC(year, 0, 1)) } }] }, orderBy: { name: "asc" }, include: { team: true, manager: { select: { name: true } } } });
  const map = await summaries(users, year, rules);
  return users.map((u) => {
    const summary = map.get(u.id)!;
    const left = summary.unlimited ? 0 : Math.max(0, summary.leave.available);
    const carry = Math.min(rules.carryOverMax, left);
    return { id: u.id, name: u.name, email: u.email, team: u.team?.name ?? "", manager: u.manager?.name ?? "", policy: u.policy, wraCovered: u.wraCovered, startDate: u.startDate, endDate: u.endDate, summary, carry, surplus: left - carry };
  });
}
