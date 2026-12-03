import readXlsxFile from "read-excel-file/node";
import type { Counter, Policy, Role } from "@prisma/client";
import { summaries } from "./balances";
import { seal } from "./crypto";
import { db } from "./db";
import { DEFAULT_RULES, addDays, countDays, roundHalf, utc } from "./rules";
import { loadContext } from "./settings";

/**
 * Reprise des données de Factorial à partir du classeur « export complet »
 * (onglets Salariés, Organigramme, Soldes par année, Absences détail).
 *
 * Elle peut être relancée autant de fois qu'on veut pendant la période en parallèle :
 * les salariés sont mis à jour, et tout ce qui venait de Factorial (absences, reports, ajustements)
 * est remplacé par le contenu du nouveau fichier. Ce qui a été saisi dans l'outil n'est jamais touché.
 *
 * De l'onglet « Données sensibles », seule la date de naissance est lue.
 */

export type ImportReport = {
  dataDate: string;
  employees: number;
  created: number;
  updated: number;
  deactivated: number;
  /** Anciens salariés repris sans accès ni coordonnées, pour l'historique de l'effectif. */
  former: number;
  demoRemoved: number;
  absences: number;
  skipped: Record<string, number>;
  balancesYear: number;
  balances: number;
  /** Salariés dont le solde a dû être recalé sur celui de Factorial, avec l'écart en jours. */
  aligned: { name: string; delta: number }[];
  warnings: string[];
};

type Cell = string | number | boolean | Date | null;
type Rows = Cell[][];

const TYPE_CODES: Record<string, string> = {
  "congés payés": "CP",
  "arrêt maladie": "MALADIE",
  "télétravail": "TT",
  "télétravail (covid/cas contact)": "TT",
  "congé parental": "PARENTAL",
  "congé maternité": "PARENTAL",
  "sans solde": "SANS_SOLDE",
};

const str = (c: Cell) => (c === null || c === undefined ? "" : String(c).trim());
const email = (c: Cell) => str(c).toLowerCase();
const num = (c: Cell) => {
  const n = typeof c === "number" ? c : Number(str(c).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
function day(c: Cell): Date | null {
  if (c instanceof Date && !Number.isNaN(c.getTime())) return utc(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate());
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(c)) ?? null;
  if (m) return utc(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const f = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(str(c));
  return f ? utc(Number(f[3]), Number(f[2]) - 1, Number(f[1])) : null;
}
/** « DUPONT » → « Dupont », « LE GALL » → « Le Gall ». Un nom déjà en minuscules est laissé tel quel. */
const tidy = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase()) : name);

/** Lit un onglet et donne accès aux colonnes par leur titre. */
function table(rows: Rows | undefined, sheet: string) {
  if (!rows || rows.length < 1) throw new Error(`L'onglet « ${sheet} » est absent du fichier.`);
  const head = rows[0].map(str);
  const index = (title: string, required = true) => {
    const i = head.findIndex((h) => h.toLowerCase().startsWith(title.toLowerCase()));
    if (i < 0 && required) throw new Error(`Colonne « ${title} » introuvable dans l'onglet « ${sheet} ».`);
    return i;
  };
  return { rows: rows.slice(1).filter((r) => r.some((c) => str(c))), index };
}

export async function importFactorial(file: Buffer, options: { dataDate: Date; actor: string }): Promise<ImportReport> {
  let sheets: { sheet: string; data: Rows }[];
  try {
    sheets = (await readXlsxFile(file)) as { sheet: string; data: Rows }[];
  } catch {
    throw new Error("Ce fichier n'est pas un classeur Excel lisible.");
  }
  const get = (name: string) => sheets.find((s) => s.sheet.toLowerCase() === name.toLowerCase())?.data;
  const people = table(get("Salariés"), "Salariés");
  const org = table(get("Organigramme"), "Organigramme");
  const balances = table(get("Soldes par année"), "Soldes par année");
  const absences = table(get("Absences détail"), "Absences détail");
  const sensitive = get("Données sensibles");

  const report: ImportReport = { dataDate: options.dataDate.toISOString(), employees: 0, created: 0, updated: 0, deactivated: 0, former: 0, demoRemoved: 0, absences: 0, skipped: {}, balancesYear: 0, balances: 0, aligned: [], warnings: [] };
  const skip = (reason: string) => (report.skipped[reason] = (report.skipped[reason] ?? 0) + 1);

  // --- Soldes : la photo la plus récente du fichier.
  const b = { year: balances.index("Année"), policy: balances.index("Politique"), mail: balances.index("E-mail pro"), acquired: balances.index("Acquis"), adjust: balances.index("Journées d'ajustement"), carry: balances.index("Jours de report"), taken: balances.index("Jours pris"), available: balances.index("Disponibles") };
  const year = Math.max(...balances.rows.map((r) => num(r[b.year]) ?? 0));
  const latest = balances.rows.filter((r) => num(r[b.year]) === year);
  // Dans Factorial, la direction est sur une politique à part, sans compteur.
  const direction = new Set(latest.filter((r) => str(r[b.acquired]).toLowerCase().startsWith("illimit")).map((r) => email(r[b.mail])));
  report.balancesYear = year;

  // --- Date de naissance : la seule colonne lue dans l'onglet des données sensibles.
  const births = new Map<string, Date>();
  if (sensitive?.length) {
    const head = sensitive[0].map(str);
    const iMail = head.findIndex((h) => h === "E-mail");
    const iBirth = head.findIndex((h) => h.startsWith("Date de naissance"));
    if (iMail >= 0 && iBirth >= 0) for (const r of sensitive.slice(1)) if (day(r[iBirth])) births.set(email(r[iMail]), day(r[iBirth])!);
  }

  const p = {
    status: people.index("Statut salarié"), first: people.index("Prénom"), last: people.index("Nom"), mail: people.index("E-mail"), start: people.index("Date de début du contrat"),
    endContract: people.index("Date de fin du contrat"), end: people.index("Date de fin (", false), title: people.index("Intitulé du poste"), job: people.index("Emploi", false), team: people.index("Équipes"),
    phone: people.index("Téléphone", false), address1: people.index("Adresse ligne 1", false), address2: people.index("Adresse ligne 2", false), city: people.index("Ville", false), zip: people.index("Code postal", false), country: people.index("Pays", false),
    emergencyName: people.index("Contact d'urgence", false), emergencyPhone: people.index("Numéro de téléphone d'urgence", false), manager: people.index("E-mail du manager", false),
  };
  const at = (r: Cell[], i: number) => (i >= 0 ? str(r[i]) : "");
  const active = people.rows.filter((r) => str(r[p.status]).toLowerCase() === "actif" && email(r[p.mail]));
  const former = people.rows.filter((r) => str(r[p.status]).toLowerCase() !== "actif" && email(r[p.mail]));
  if (active.length === 0) throw new Error("Aucun salarié actif dans l'onglet « Salariés ».");

  const ctx = await loadContext();
  const types = Object.fromEntries((await db.leaveType.findMany()).map((t) => [t.code, t]));

  await db.$transaction(
    async (tx) => {
      // Les comptes de démonstration disparaissent dès que de vraies données arrivent.
      report.demoRemoved = (await tx.user.deleteMany({ where: { email: { endsWith: "@demo.local" } } })).count;
      await tx.team.deleteMany({ where: { users: { none: {} } } });

      const ids = new Map<string, string>();
      const known = new Set<string>();
      for (const r of active) {
        const mail = email(r[p.mail]);
        const teamName = at(r, p.team).split(",")[0].trim();
        const team = teamName ? await tx.team.upsert({ where: { name: teamName }, update: {}, create: { name: teamName } }) : null;
        const policy: Policy = direction.has(mail) ? "DIRECTION" : "STANDARD";
        const address = [at(r, p.address1), at(r, p.address2), [at(r, p.zip), at(r, p.city)].filter(Boolean).join(" "), at(r, p.country)].filter(Boolean).join(", ");
        const data = {
          name: `${at(r, p.first)} ${tidy(at(r, p.last))}`.trim(),
          jobTitle: (at(r, p.title) || at(r, p.job)).slice(0, 120),
          teamId: team?.id ?? null,
          policy,
          startDate: day(r[p.start]),
          endDate: (p.end >= 0 ? day(r[p.end]) : null) ?? day(r[p.endContract]),
          active: true,
        };
        // Les coordonnées ne remplacent celles de l'outil que si Factorial en a : le salarié peut les avoir corrigées ici.
        const contact = {
          ...(at(r, p.phone) ? { phone: seal(at(r, p.phone).slice(0, 40)) } : {}),
          ...(address ? { address: seal(address.slice(0, 300)) } : {}),
          ...(at(r, p.emergencyName) ? { emergencyName: seal(at(r, p.emergencyName).slice(0, 120)) } : {}),
          ...(at(r, p.emergencyPhone) ? { emergencyPhone: seal(at(r, p.emergencyPhone).slice(0, 40)) } : {}),
          ...(births.has(mail) ? { birthDate: births.get(mail)! } : {}),
        };
        const existing = await tx.user.findUnique({ where: { email: mail } });
        if (existing) {
          // Une fiche déjà dans l'outil n'est plus touchée : poste, équipe, manager, régime et accès se gèrent ici.
          // La reprise ne sert plus qu'à ajouter les nouveaux et à mettre à jour congés et soldes.
          report.updated++;
          ids.set(mail, existing.id);
          known.add(existing.id);
        } else {
          // Droits de départ : la direction administre, l'équipe RH voit tout. Un administrateur peut les changer ensuite.
          const role: Role = policy === "DIRECTION" ? "ADMIN" : teamName.toLowerCase() === "rh" ? "RH" : "SALARIE";
          const created = await tx.user.create({ data: { email: mail, role, ...data, ...contact } });
          report.created++;
          ids.set(mail, created.id);
        }
      }
      report.employees = ids.size;

      // Anciens salariés : repris sans accès, sans coordonnées et sans manager. Ils servent à l'historique
      // de l'effectif (arrivées, départs) et à ranger leurs documents. Un compte encore ouvert est fermé.
      for (const r of former) {
        const mail = email(r[p.mail]);
        if (ids.has(mail)) continue;
        const endDate = (p.end >= 0 ? day(r[p.end]) : null) ?? day(r[p.endContract]);
        const teamName = at(r, p.team).split(",")[0].trim();
        const team = teamName ? await tx.team.findUnique({ where: { name: teamName } }) : null;
        const data = { name: `${at(r, p.first)} ${tidy(at(r, p.last))}`.trim(), jobTitle: (at(r, p.title) || at(r, p.job)).slice(0, 120), teamId: team?.id ?? null, startDate: day(r[p.start]), endDate, active: false, managerId: null };
        // Un ancien déjà présent dans l'outil reste tel quel : c'est la RH qui met fin aux contrats ici.
        if (!(await tx.user.findUnique({ where: { email: mail } }))) await tx.user.create({ data: { email: mail, ...data } });
        report.former++;
      }

      // --- Organigramme : le valideur des absences l'emporte sur le manager quand ils diffèrent.
      const o = { mail: org.index("E-mail"), manager: org.index("E-mail du manager"), approver: org.index("E-mail responsable des absences", false) };
      const bosses = new Map(org.rows.map((r) => [email(r[o.mail]), (o.approver >= 0 ? email(r[o.approver]) : "") || email(r[o.manager])]));
      for (const [mail, id] of ids) {
        if (known.has(id)) continue;
        const boss = bosses.get(mail) ?? (p.manager >= 0 ? email(active.find((r) => email(r[p.mail]) === mail)?.[p.manager] ?? null) : "");
        const bossId = boss && boss !== mail ? ids.get(boss) : undefined;
        if (boss && !bossId && boss !== mail) report.warnings.push(`Manager introuvable parmi les actifs pour ${mail}.`);
        await tx.user.update({ where: { id }, data: { managerId: direction.has(mail) ? null : (bossId ?? null) } });
      }
      const managers = new Map((await tx.user.findMany({ where: { id: { in: [...ids.values()] } }, select: { id: true, managerId: true } })).map((u) => [u.id, u.managerId]));

      // --- Absences : tout ce qui venait de Factorial est remplacé.
      // Sauf une absence annulée dans l'outil par la RH : elle reste annulée et n'est pas recréée.
      const cancelled = await tx.leaveRequest.findMany({ where: { source: "FACTORIAL", status: "ANNULEE" }, select: { userId: true, startDate: true, endDate: true } });
      await tx.leaveRequest.deleteMany({ where: { source: "FACTORIAL", status: { not: "ANNULEE" } } });
      await tx.credit.deleteMany({ where: { source: "FACTORIAL" } });
      const own = await tx.leaveRequest.findMany({ where: { status: { in: ["APPROUVEE", "EN_ATTENTE"] } }, select: { userId: true, startDate: true, endDate: true } });
      const a = { mail: absences.index("E-mail pro"), start: absences.index("Date de début"), end: absences.index("Date de fin"), days: absences.index("Durée"), unit: absences.index("Heure/Jour"), type: absences.index("Type d'absence"), note: absences.index("Description", false) };
      const noHolidays = new Set<string>();
      const plain = { ...DEFAULT_RULES, lastWednesdayOff: false };
      const toCreate = [];
      for (const r of absences.rows) {
        const userId = ids.get(email(r[a.mail]));
        if (!userId) { skip("salarié parti ou inconnu"); continue; }
        const label = str(r[a.type]).toLowerCase();
        // L'après-midi du dernier mercredi est désormais offerte automatiquement : plus besoin de la poser.
        if (label.startsWith("dernier mercredi")) { skip("dernier mercredi du mois (automatique dans l'outil)"); continue; }
        const type = types[TYPE_CODES[label] ?? ""];
        if (!type) { skip(`type inconnu : ${str(r[a.type])}`); continue; }
        const start = day(r[a.start]);
        const end = day(r[a.end]);
        const days = num(r[a.days]);
        if (!start || !end || end < start || days === null || days <= 0 || str(r[a.unit]) !== "days") { skip("ligne incomplète"); continue; }
        if (own.some((x) => x.userId === userId && x.startDate <= end && x.endDate >= start)) { skip("déjà saisie dans l'outil"); continue; }
        if (cancelled.some((x) => x.userId === userId && x.startDate.getTime() === start.getTime() && x.endDate.getTime() === end.getTime())) { skip("annulée dans l'outil"); continue; }
        // Factorial fait foi pour le nombre de jours. Une absence à cheval sur deux années est répartie au prorata des jours ouvrés.
        let first = days;
        if (start.getUTCFullYear() !== end.getUTCFullYear()) {
          const total = countDays(start, end, "JOURNEE", noHolidays, plain);
          first = total > 0 ? Math.min(days, roundHalf((days * countDays(start, end, "JOURNEE", noHolidays, plain, start.getUTCFullYear())) / total)) : days;
        }
        const single = start.getTime() === end.getTime();
        toCreate.push({
          userId, typeId: type.id, startDate: start, endDate: end, part: single && days === 0.5 ? ("MATIN" as const) : ("JOURNEE" as const), days, daysFirstYear: first,
          comment: a.note >= 0 ? str(r[a.note]).slice(0, 500) : "", status: "APPROUVEE" as const, approverId: managers.get(userId) ?? null, decidedAt: start, source: "FACTORIAL", createdAt: addDays(start, -1),
        });
      }
      for (let i = 0; i < toCreate.length; i += 500) await tx.leaveRequest.createMany({ data: toCreate.slice(i, i + 500) });
      report.absences = toCreate.length;

      // --- Soldes de l'année : report et ajustements repris tels quels.
      const targets = new Map<string, number>();
      for (const r of latest) {
        const userId = ids.get(email(r[b.mail]));
        const acquired = num(r[b.acquired]);
        const available = num(r[b.available]);
        if (!userId || acquired === null || available === null) continue;
        const adjust = num(r[b.adjust]) ?? 0;
        const taken = num(r[b.taken]) ?? 0;
        // Factorial n'affiche pas le report dans sa colonne : il se déduit du solde disponible.
        const carried = Math.max(0, roundHalf(available - (acquired + adjust + (num(r[b.carry]) ?? 0) - taken)) + (num(r[b.carry]) ?? 0));
        await tx.credit.create({ data: { userId, counter: "CONGES" as Counter, kind: "REPORT", year, days: carried, reason: `Report ${year - 1} repris de Factorial`, source: "FACTORIAL" } });
        if (adjust !== 0) await tx.credit.create({ data: { userId, counter: "CONGES", kind: "AJUSTEMENT", year, days: adjust, reason: "Jours fériés travaillés et ajustements repris de Factorial", source: "FACTORIAL" } });
        targets.set(userId, available);
        report.balances++;
      }

      // --- Contrôle : le solde calculé par l'outil doit retomber sur celui de Factorial. Sinon il est recalé, et c'est signalé.
      const users = await tx.user.findMany({ where: { id: { in: [...targets.keys()] } } });
      const fromTool = await tx.leaveRequest.findMany({ where: { userId: { in: [...targets.keys()] }, source: { not: "FACTORIAL" }, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, type: { counter: "CONGES" } }, select: { userId: true, startDate: true, endDate: true, days: true, daysFirstYear: true } });
      // Les jours ajoutés ou retirés dans l'outil (ajustements RH, fériés travaillés) s'ajoutent au solde Factorial : l'alignement ne les annule pas.
      const toolCredits = await tx.credit.findMany({ where: { userId: { in: [...targets.keys()] }, source: { not: "FACTORIAL" }, status: "APPROUVEE", counter: "CONGES", year }, select: { userId: true, days: true } });
      const computed = await summaries(users, year, ctx.rules, tx);
      for (const user of users) {
        const inTool = fromTool.filter((x) => x.userId === user.id).reduce((s, x) => s + (x.startDate.getUTCFullYear() === year ? Number(x.daysFirstYear) : 0) + (x.endDate.getUTCFullYear() === year && x.startDate.getUTCFullYear() !== year ? Number(x.days) - Number(x.daysFirstYear) : 0), 0);
        const added = toolCredits.filter((c) => c.userId === user.id).reduce((s, c) => s + Number(c.days), 0);
        const delta = roundHalf(targets.get(user.id)! - inTool + added - computed.get(user.id)!.leave.available);
        if (delta !== 0) {
          await tx.credit.create({ data: { userId: user.id, counter: "CONGES", kind: "AJUSTEMENT", year, days: delta, reason: "Alignement sur le solde Factorial", source: "FACTORIAL" } });
          report.aligned.push({ name: user.name, delta });
        }
      }

      await tx.setting.upsert({ where: { key: "importAt" }, update: { value: report.dataDate }, create: { key: "importAt", value: report.dataDate } });
      await tx.setting.upsert({ where: { key: "importReport" }, update: { value: JSON.stringify(report) }, create: { key: "importReport", value: JSON.stringify(report) } });
      await tx.auditLog.create({ data: { actor: options.actor, action: "Reprise Factorial", detail: `${report.employees} salariés · ${report.absences} absences · soldes ${year}` } });
    },
    { timeout: 180_000, maxWait: 20_000 },
  );
  return report;
}

/** Date des données Factorial affichée dans l'outil, ou null si aucune reprise n'a eu lieu. */
export async function lastImport(): Promise<{ at: Date; report: ImportReport | null } | null> {
  const rows = await db.setting.findMany({ where: { key: { in: ["importAt", "importReport"] } } });
  const at = rows.find((r) => r.key === "importAt")?.value;
  if (!at) return null;
  let report: ImportReport | null = null;
  try {
    report = JSON.parse(rows.find((r) => r.key === "importReport")?.value ?? "null");
  } catch {}
  return { at: new Date(at), report };
}

export const formatStamp = (date: Date) => date.toLocaleString("fr-FR", { timeZone: "Indian/Mauritius", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(":", "h");
