/**
 * Réglages par défaut (types d'absence, jours fériés), ajoutés seulement s'ils manquent.
 * Avec --demo : une entreprise fictive pour essayer l'outil. Aucune donnée réelle de salarié ici.
 */
import { PrismaClient, type DayPart, type Policy, type Role } from "@prisma/client";
import { encrypt, seal } from "../src/lib/crypto";
import { DEFAULT_RULES, addDays, countDays, today, utc } from "../src/lib/rules";

const db = new PrismaClient();

const TYPES = [
  { code: "CP", name: "Congés payés", color: "#0fa89b", counter: "CONGES", needsApproval: true, rhOnly: false, attachment: false },
  { code: "TT", name: "Télétravail", color: "#7c5cd6", counter: "TELETRAVAIL", needsApproval: true, rhOnly: false, attachment: false },
  { code: "MALADIE", name: "Arrêt maladie", color: "#ff9838", counter: "MALADIE", needsApproval: false, rhOnly: false, attachment: true },
  { code: "FAMILLE", name: "Événement familial", color: "#ee4c74", counter: "AUCUN", needsApproval: true, rhOnly: false, attachment: true },
  { code: "SANS_SOLDE", name: "Sans solde", color: "#7b7186", counter: "AUCUN", needsApproval: true, rhOnly: false, attachment: false },
  { code: "PARENTAL", name: "Congé parental", color: "#d9488f", counter: "AUCUN", needsApproval: false, rhOnly: true, attachment: true },
] as const;

/** Jours fériés officiels de Maurice. L'Eid-Ul-Fitr est provisoire : la RH peut le déplacer dans l'administration. */
const HOLIDAYS: [string, string][] = [
  ["2027-01-01", "Nouvel An"],
  ["2027-01-02", "Nouvel An (2e jour)"],
  ["2027-01-22", "Thaipoosam Cavadee"],
  ["2027-02-01", "Abolition de l'esclavage"],
  ["2027-02-06", "Nouvel An chinois"],
  ["2027-03-06", "Maha Shivaratree"],
  ["2027-03-10", "Eid-Ul-Fitr (date provisoire)"],
  ["2027-03-12", "Indépendance et République"],
  ["2027-04-07", "Ougadi"],
  ["2027-05-01", "Fête du Travail"],
  ["2027-09-05", "Ganesh Chaturthi"],
  ["2027-09-06", "Lendemain de Ganesh Chaturthi"],
  ["2027-10-29", "Divali"],
  ["2027-11-01", "Toussaint"],
  ["2027-11-02", "Arrivée des travailleurs engagés"],
  ["2027-12-25", "Noël"],
  // 2026 : liste officielle, avec Ganesh Chaturthi au 15 septembre comme dans le calendrier Factorial de BMS.
  ["2026-01-01", "Nouvel An"],
  ["2026-01-02", "Nouvel An (2e jour)"],
  ["2026-02-01", "Abolition de l'esclavage et Thaipoosam Cavadee"],
  ["2026-02-15", "Maha Shivaratree"],
  ["2026-02-17", "Nouvel An chinois"],
  ["2026-03-12", "Indépendance et République"],
  ["2026-03-19", "Ougadi"],
  ["2026-03-21", "Eid-Ul-Fitr"],
  ["2026-05-01", "Fête du Travail"],
  ["2026-08-15", "Assomption"],
  ["2026-09-15", "Ganesh Chaturthi"],
  ["2026-11-02", "Arrivée des travailleurs engagés"],
  ["2026-11-08", "Divali"],
  ["2026-11-09", "Lendemain de Divali"],
  ["2026-12-25", "Noël"],
];

async function defaults() {
  for (const [position, type] of TYPES.entries()) {
    await db.leaveType.upsert({ where: { code: type.code }, update: {}, create: { ...type, position } });
  }
  // Les jours fériés ne sont posés que pour une année encore vide : une date supprimée ou déplacée
  // dans Réglages ne doit pas revenir à chaque redémarrage.
  for (const year of new Set(HOLIDAYS.map(([date]) => date.slice(0, 4)))) {
    const existing = await db.holiday.count({ where: { date: { gte: new Date(`${year}-01-01T00:00:00Z`), lte: new Date(`${year}-12-31T00:00:00Z`) } } });
    if (existing) continue;
    for (const [date, name] of HOLIDAYS.filter(([d]) => d.startsWith(year))) {
      const day = new Date(`${date}T00:00:00Z`);
      await db.holiday.upsert({ where: { date: day }, update: {}, create: { date: day, name } });
    }
  }
}

type Demo = { name: string; title: string; team: string; boss?: string; role?: Role; policy?: Policy; start: [number, number, number]; wra?: boolean; finance?: boolean };

const PEOPLE: Demo[] = [
  { name: "Camille Roussel", title: "Co-fondatrice", team: "Direction", role: "ADMIN", policy: "DIRECTION", start: [2015, 2, 4] },
  { name: "Hugo Marchetti", title: "Co-fondateur", team: "Direction", boss: "Camille Roussel", role: "ADMIN", policy: "DIRECTION", start: [2015, 2, 4] },
  { name: "Anaëlle Poudret", title: "Responsable RH", team: "RH", boss: "Camille Roussel", role: "RH", start: [2021, 8, 6] },
  { name: "Kevin Appadoo", title: "Chargé RH", team: "RH", boss: "Anaëlle Poudret", role: "RH", start: [2024, 1, 12], wra: true },
  { name: "Sophie Lagesse", title: "Head of Sales", team: "Sales", boss: "Hugo Marchetti", start: [2019, 1, 18] },
  { name: "Yash Ramdin", title: "Team Lead Sales", team: "Sales", boss: "Sophie Lagesse", start: [2021, 5, 14] },
  { name: "Léa Fontaine", title: "Brand Manager", team: "Sales", boss: "Yash Ramdin", start: [2023, 8, 4] },
  { name: "Nitish Beeharry", title: "Brand Manager", team: "Sales", boss: "Yash Ramdin", start: [2024, 3, 2], wra: true },
  { name: "Chloé Martin", title: "Brand Manager", team: "Sales", boss: "Yash Ramdin", start: [2026, 6, 6] },
  { name: "Darshan Gopaul", title: "Brand Manager junior", team: "Sales", boss: "Sophie Lagesse", start: [2026, 9, 19], wra: true },
  { name: "Thomas Bertin", title: "Head of Sourcing", team: "Sourcing", boss: "Camille Roussel", start: [2018, 10, 5] },
  { name: "Priya Seetohul", title: "Sourceuse", team: "Sourcing", boss: "Thomas Bertin", start: [2022, 2, 21], wra: true },
  { name: "Julien Perrot", title: "Sourceur", team: "Sourcing", boss: "Thomas Bertin", start: [2025, 0, 13] },
  { name: "Mégane Dubreuil", title: "Acheteuse", team: "Sourcing", boss: "Thomas Bertin", start: [2023, 4, 2] },
  { name: "Olivier Tang", title: "Head of Supply Chain", team: "Supply Chain", boss: "Hugo Marchetti", start: [2020, 6, 1] },
  { name: "Vanessa Jhurry", title: "Team Lead Order Management", team: "Supply Chain", boss: "Olivier Tang", start: [2022, 9, 10], wra: true },
  { name: "Ryan Soobrayen", title: "Supply planner", team: "Supply Chain", boss: "Vanessa Jhurry", start: [2024, 7, 19], wra: true },
  { name: "Emma Lefèvre", title: "Supply planner", team: "Supply Chain", boss: "Vanessa Jhurry", start: [2025, 5, 2] },
  { name: "Inès Caron", title: "Responsable Créa", team: "Marketing", boss: "Camille Roussel", start: [2020, 0, 20] },
  { name: "Arvind Luchmun", title: "Graphiste", team: "Marketing", boss: "Inès Caron", start: [2023, 1, 6], wra: true },
  { name: "Manon Girard", title: "Launch Manager", team: "Marketing", boss: "Inès Caron", start: [2024, 10, 4] },
  { name: "Zoé Hardy", title: "Stagiaire Créa", team: "Marketing", boss: "Inès Caron", policy: "STAGIAIRE", start: [2026, 8, 7] },
  { name: "Mathis Renaud", title: "Responsable Data", team: "Data", boss: "Hugo Marchetti", start: [2022, 3, 4] },
  { name: "Nathalie Rivière", title: "CFO", team: "Finance", boss: "Hugo Marchetti", finance: true, start: [2019, 3, 1] },
  { name: "Aisha Peerbaccus", title: "Analyste Data", team: "Data", boss: "Mathis Renaud", start: [2025, 2, 3], wra: true },
];

const slug = (name: string) => name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/ /g, ".");

async function demo() {
  if (await db.user.count({ where: { email: { endsWith: "@demo.local" } } })) return;
  const holidays = new Set(HOLIDAYS.map(([d]) => d));
  const ids = new Map<string, string>();
  for (const p of PEOPLE) {
    const team = await db.team.upsert({ where: { name: p.team }, update: {}, create: { name: p.team } });
    const user = await db.user.create({
      data: { email: `${slug(p.name)}@demo.local`, name: p.name, jobTitle: p.title, teamId: team.id, role: p.role ?? "SALARIE", policy: p.policy ?? "STANDARD", startDate: utc(...p.start), wraCovered: p.wra ?? false, finance: p.finance ?? false, managerId: p.boss ? ids.get(p.boss) : null },
    });
    ids.set(p.name, user.id);
  }
  // Quelques profils remplis, avec des anniversaires proches pour l'écran d'accueil.
  const base = today();
  for (const [i, name] of ["Nitish Beeharry", "Chloé Martin", "Yash Ramdin", "Inès Caron", "Kevin Appadoo"].entries()) {
    const day = addDays(base, [0, 3, 9, 16, 24][i]);
    await db.user.update({ where: { id: ids.get(name)! }, data: { birthDate: utc(1988 + i * 2, day.getUTCMonth(), day.getUTCDate()), showBirthday: true, phone: seal(`+230 5${700 + i} 00${10 + i}`), emergencyName: seal("Contact fictif"), emergencyPhone: seal(`+230 5${800 + i} 00${20 + i}`) } });
  }
  const types = Object.fromEntries((await db.leaveType.findMany()).map((t) => [t.code, t.id]));
  const now = today();
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n;

  const add = async (name: string, code: string, from: Date, length: number, status: "APPROUVEE" | "EN_ATTENTE" = "APPROUVEE", part: DayPart = "JOURNEE", comment = "") => {
    const userId = ids.get(name)!;
    const user = PEOPLE.find((p) => p.name === name)!;
    if (from < utc(...user.start)) return;
    while (from.getUTCDay() === 0 || from.getUTCDay() === 6) from = addDays(from, 1);
    const to = part === "JOURNEE" ? addDays(from, length - 1) : from;
    const days = countDays(from, to, part, holidays, DEFAULT_RULES);
    if (days <= 0) return;
    if (await db.leaveRequest.findFirst({ where: { userId, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, startDate: { lte: to }, endDate: { gte: from } } })) return;
    const boss = user.boss ? ids.get(user.boss)! : null;
    await db.leaveRequest.create({
      data: { userId, typeId: types[code], startDate: from, endDate: to, part, days, daysFirstYear: countDays(from, to, part, holidays, DEFAULT_RULES, from.getUTCFullYear()), comment, status, approverId: boss, decidedById: status === "APPROUVEE" ? boss : null, decidedAt: status === "APPROUVEE" ? addDays(from, -10) : null },
    });
  };

  // Une année d'historique vraisemblable, puis les fêtes de fin d'année et quelques demandes en attente.
  for (const p of PEOPLE) {
    for (let i = 0; i < 5; i++) await add(p.name, "CP", addDays(utc(2026, 0, 12), rand(300)), 1 + rand(5));
    for (let i = 0; i < 4; i++) await add(p.name, "TT", addDays(utc(2026, 0, 12), rand(320)), 1);
    if (rand(3) > 0) await add(p.name, "MALADIE", addDays(utc(2026, 1, 2), rand(280)), 1 + rand(2));
    if (rand(2)) await add(p.name, "CP", addDays(utc(2026, 0, 12), rand(300)), 1, "APPROUVEE", rand(2) ? "MATIN" : "APRES_MIDI");
  }
  for (const name of ["Léa Fontaine", "Julien Perrot", "Emma Lefèvre", "Inès Caron", "Thomas Bertin", "Sophie Lagesse", "Anaëlle Poudret", "Mathis Renaud", "Manon Girard"]) {
    await add(name, "CP", utc(2026, 11, 21 + rand(3)), 5 + rand(6));
  }
  await add("Nitish Beeharry", "CP", addDays(now, 12), 3, "EN_ATTENTE", "JOURNEE", "Mariage de mon cousin à Rodrigues.");
  await add("Chloé Martin", "CP", addDays(now, 20), 5, "EN_ATTENTE", "JOURNEE", "Retour en France pour les fêtes.");
  await add("Léa Fontaine", "TT", addDays(now, 5), 1, "EN_ATTENTE");
  await add("Ryan Soobrayen", "CP", addDays(now, 9), 2, "EN_ATTENTE");
  await add("Arvind Luchmun", "CP", addDays(now, 15), 1, "EN_ATTENTE", "APRES_MIDI", "Rendez-vous à la banque.");
  await add("Priya Seetohul", "TT", addDays(now, 3), 2, "EN_ATTENTE");
  await add("Kevin Appadoo", "MALADIE", addDays(now, -1), 2);
  await add("Vanessa Jhurry", "TT", now, 1);
  await add("Yash Ramdin", "CP", addDays(now, 2), 4);

  // Reports repris de l'année précédente et un jour férié travaillé, comme après la reprise Factorial.
  for (const p of PEOPLE.filter((x) => !x.policy && x.start[0] < 2026)) {
    await db.credit.create({ data: { userId: ids.get(p.name)!, counter: "CONGES", kind: "REPORT", year: 2026, days: rand(11) / 2, reason: "Report 2025" } });
  }
  await db.credit.create({ data: { userId: ids.get("Léa Fontaine")!, counter: "CONGES", kind: "FERIE_TRAVAILLE", year: 2026, days: 1, reason: "Divali travaillé", workedDate: utc(2026, 10, 8) } });
  await db.credit.create({ data: { userId: ids.get("Julien Perrot")!, counter: "CONGES", kind: "FERIE_TRAVAILLE", year: 2026, days: 1, reason: "Noël travaillé", workedDate: utc(2026, 11, 25), status: "EN_ATTENTE", approverId: ids.get("Thomas Bertin")! } });

  // Quelques notes de frais à chaque étape : chez le manager, à rembourser, remboursée, refusée.
  const receipt = { filename: "justificatif-fictif.pdf", mimeType: "application/pdf", size: 40, data: encrypt(Buffer.from("%PDF-1.4\n% justificatif fictif\n")) };
  const expense = async (name: string, daysAgo: number, amount: number, currency: string, category: string, description: string, status: "EN_ATTENTE" | "VALIDEE" | "REMBOURSEE" | "REFUSEE", note = "") => {
    const boss = ids.get(PEOPLE.find((p) => p.name === name)!.boss!)!;
    const decided = status !== "EN_ATTENTE";
    await db.expense.create({
      data: { ...receipt, userId: ids.get(name)!, date: addDays(now, -daysAgo), amount, currency, category, description, status, approverId: boss, decidedById: decided ? boss : null, decidedAt: decided ? addDays(now, -daysAgo + 2) : null, decisionNote: note, paidById: status === "REMBOURSEE" ? ids.get("Nathalie Rivière")! : null, paidAt: status === "REMBOURSEE" ? addDays(now, -daysAgo + 6) : null },
    });
  };
  await expense("Nitish Beeharry", 3, 680, "MUR", "Transport", "Taxi pour le salon à Ébène", "EN_ATTENTE");
  await expense("Chloé Martin", 5, 2450, "MUR", "Client et réception", "Déjeuner avec un fournisseur", "EN_ATTENTE");
  await expense("Priya Seetohul", 12, 189, "EUR", "Hébergement", "Nuit d'hôtel, visite d'usine", "VALIDEE");
  await expense("Ryan Soobrayen", 9, 1200, "MUR", "Fournitures", "Étiquettes et cartons d'échantillons", "VALIDEE");
  await expense("Julien Perrot", 15, 3150.5, "MUR", "Transport", "Billets de bus et taxi, tournée fournisseurs", "VALIDEE");
  await expense("Arvind Luchmun", 30, 29, "EUR", "Abonnement ou logiciel", "Banque d'images, un mois", "REMBOURSEE");
  await expense("Emma Lefèvre", 20, 950, "MUR", "Repas", "Dîner d'équipe", "REFUSEE", "Ce dîner était déjà pris en charge par BMS.");
}

async function main() {
  await defaults();
  const wantsDemo = process.argv.includes("--demo") || (process.env.SEED_DEMO_ON_EMPTY === "true" && (await db.user.count()) === 0);
  if (wantsDemo) await demo();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
