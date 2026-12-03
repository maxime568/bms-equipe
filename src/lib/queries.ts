import type { DayPart } from "@prisma/client";
import type { DayMark } from "@/components/YearCalendar";
import { db } from "./db";
import { addDays, ymd } from "./rules";

type Marked = { startDate: Date; endDate: Date; part: DayPart; status: string; type: { name: string; color: string } };

/** Chaque jour couvert par une absence, avec sa couleur. */
export function dayMarks(requests: Marked[]): Record<string, DayMark> {
  const marks: Record<string, DayMark> = {};
  for (const r of requests) {
    for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) {
      const key = ymd(d);
      // Une absence validée l'emporte sur une demande en attente le même jour.
      if (marks[key] && !marks[key].pending) continue;
      marks[key] = { color: r.type.color, label: r.type.name, pending: r.status === "EN_ATTENTE", half: r.part !== "JOURNEE", afternoon: r.part === "APRES_MIDI" };
    }
  }
  return marks;
}

/** Ce qu'il faut à la fenêtre « Poser une absence ». */
export async function dialogData(userId: string) {
  const [types, people] = await Promise.all([
    db.leaveType.findMany({ where: { active: true }, orderBy: { position: "asc" }, select: { id: true, name: true, color: true, counter: true, needsApproval: true, rhOnly: true, attachment: true } }),
    db.user.findMany({ where: { active: true, id: { not: userId } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { types, people };
}
