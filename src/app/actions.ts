"use server";

import type { Counter, DayPart, DocKind, Policy, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { isHR, requireUser, teamOf, type CurrentUser } from "@/lib/auth";
import { summaryFor } from "@/lib/balances";
import { encrypt, seal, unseal } from "@/lib/crypto";
import { CATEGORIES, CURRENCIES, formatAmount, isFinance } from "@/lib/expenses";
import { importFactorial } from "@/lib/factorial";
import { db } from "@/lib/db";
import { audit, notify } from "@/lib/email";
import { getFile, safeMimeType, validateFile } from "@/lib/files";
import { addDays, countDays, formatDate, formatDays, formatRange, parseYmd, today, ymd } from "@/lib/rules";
import { MAX_PHOTO_SIZE, TEAM_PAGE_URL, matchPortrait, parseTeamPage, sniffImage, type Candidate } from "@/lib/photos";
import { FUN_FACTS } from "@/lib/fun";
import { BLOOD_GROUPS, GENDERS } from "@/lib/profile";
import { KUDO_KINDS } from "@/lib/kudos";
import { weekOf } from "@/lib/guess";
import { loadContext, SETTING_DEFAULTS, type SettingKey } from "@/lib/settings";

export type Result = { ok: true; message?: string; celebrate?: boolean } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const refresh = () => revalidatePath("/", "layout");
const PARTS: DayPart[] = ["JOURNEE", "MATIN", "APRES_MIDI"];

/** Absences des collègues proches (même manager, ou équipe dirigée) qui croisent une période. */
async function overlapping(userId: string, managerId: string | null, start: Date, end: Date) {
  const peers = await db.user.findMany({
    where: { active: true, id: { not: userId }, OR: [...(managerId ? [{ managerId }] : []), { managerId: userId }] },
    select: { id: true, name: true },
  });
  if (!peers.length) return [];
  const rows = await db.leaveRequest.findMany({
    where: { userId: { in: peers.map((p) => p.id) }, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, startDate: { lte: end }, endDate: { gte: start }, type: { counter: { not: "TELETRAVAIL" } } },
    select: { userId: true },
  });
  const absent = new Set(rows.map((r) => r.userId));
  return peers.filter((p) => absent.has(p.id)).map((p) => p.name);
}

type RequestInput = { typeId: string; start: string; end: string; part: string; forUserId?: string };

async function checkRequest(actor: CurrentUser, input: RequestInput) {
  const target = input.forUserId && input.forUserId !== actor.id ? await db.user.findUnique({ where: { id: input.forUserId } }) : actor;
  if (!target || !target.active) return { error: "Salarié introuvable." };
  if (target.id !== actor.id && !isHR(actor)) return { error: "Seule la RH peut poser une absence pour quelqu'un d'autre." };
  const type = await db.leaveType.findUnique({ where: { id: input.typeId } });
  if (!type || !type.active) return { error: "Choisis un type d'absence." };
  if (type.rhOnly && !isHR(actor)) return { error: `« ${type.name} » est posé par la RH : écris-lui.` };
  const part = PARTS.includes(input.part as DayPart) ? (input.part as DayPart) : "JOURNEE";
  const start = parseYmd(input.start);
  const end = part === "JOURNEE" ? parseYmd(input.end || input.start) : start;
  if (!start || !end) return { error: "Choisis une date." };
  if (end < start) return { error: "La date de fin est avant la date de début." };
  if (end.getUTCFullYear() - start.getUTCFullYear() > 1) return { error: "Une absence ne peut pas couvrir plus de deux années : pose-la en deux fois." };
  if (target.startDate && start < target.startDate) return { error: "Cette date est avant ton arrivée chez BMS." };
  if (target.endDate && end > target.endDate) return { error: "Cette date est après la fin du contrat." };
  const ctx = await loadContext();
  const days = countDays(start, end, part, ctx.holidays, ctx.rules);
  if (days <= 0) return { error: "Il n'y a aucun jour travaillé dans cette période (week-end, jour férié ou après-midi déjà offerte)." };
  const daysFirstYear = countDays(start, end, part, ctx.holidays, ctx.rules, start.getUTCFullYear());

  const clashes = await db.leaveRequest.findMany({
    where: { userId: target.id, status: { in: ["APPROUVEE", "EN_ATTENTE"] }, startDate: { lte: end }, endDate: { gte: start } },
    include: { type: true },
  });
  // Deux demi-journées différentes le même jour restent possibles (congé le matin, télétravail l'après-midi).
  // Chaque demande déjà posée sur la période doit être l'autre moitié de la journée, pas seulement la première trouvée.
  const clash = clashes.find((c) => !(part !== "JOURNEE" && c.part !== "JOURNEE" && c.part !== part));
  if (clash) return { error: `Tu as déjà « ${clash.type.name} » ${formatRange(clash.startDate, clash.endDate, clash.part)}.` };

  const year = start.getUTCFullYear();
  const summary = await summaryFor(target, year, ctx.rules);
  const warnings: string[] = [];
  let after: number | null = null;
  if (!summary.unlimited && type.counter === "CONGES") {
    after = summary.leave.available - daysFirstYear;
    if (after < 0) warnings.push(`Solde insuffisant : il manquera ${formatDays(-after)} sur ${year}. La demande reste possible, ton manager le verra.`);
  }
  if (!summary.unlimited && type.counter === "TELETRAVAIL") {
    after = summary.remote.left - daysFirstYear;
    if (after < 0) warnings.push(`Tu dépasses tes ${formatDays(summary.remote.quota)} de télétravail de ${formatDays(-after)} sur ${year}.`);
  }
  const certificateAfter = Number(ctx.settings.sickCertificateAfter) || 3;
  if (type.counter === "MALADIE" && days > certificateAfter) warnings.push(`Au-delà de ${certificateAfter} jours, un certificat médical est demandé : joins-le ici, seule la RH le verra.`);
  const overlaps = await overlapping(target.id, target.managerId, start, end);
  return { target, type, part, start, end, days, daysFirstYear, after, warnings, overlaps, year };
}

/** Aperçu en direct dans la fenêtre de demande : jours décomptés, solde après, collègues absents. */
export async function previewRequest(input: RequestInput) {
  const actor = await requireUser();
  const checked = await checkRequest(actor, input);
  if ("error" in checked) return { error: checked.error };
  const { type, days, after, warnings, overlaps, start, end, part } = checked;
  return { days, after, counter: type.counter, warnings, overlaps, label: formatRange(start, end, part), needsApproval: type.needsApproval };
}

export async function createRequest(form: FormData): Promise<Result> {
  const actor = await requireUser();
  const checked = await checkRequest(actor, { typeId: text(form, "typeId"), start: text(form, "start"), end: text(form, "end"), part: text(form, "part"), forUserId: text(form, "forUserId") || undefined });
  if ("error" in checked) return fail(checked.error!);
  const { target, type, part, start, end, days, daysFirstYear } = checked;
  const comment = text(form, "comment").slice(0, 500);
  const file = getFile(form, "file");
  if (file) {
    const problem = await validateFile(file);
    if (problem) return fail(problem);
  }

  // Le salarié peut désigner un valideur remplaçant, par exemple quand son manager est en congé.
  const delegateId = text(form, "delegateId");
  // Seul un manager ou la RH peut être choisi : on ne fait pas valider ses congés par un collègue de son choix.
  const delegate = delegateId && delegateId !== target.id ? await db.user.findFirst({ where: { id: delegateId, active: true, OR: [{ reports: { some: { active: true } } }, { role: { in: ["ADMIN", "RH"] } }] } }) : null;
  if (delegateId && delegateId !== target.id && !delegate) return fail("Ce remplaçant ne peut pas valider de congés : choisis un manager.");
  const approverId = delegate?.id ?? target.managerId;
  const onBehalf = target.id !== actor.id;
  const auto = !type.needsApproval || target.policy === "DIRECTION" || !approverId || onBehalf;

  const request = await db.leaveRequest.create({
    data: {
      userId: target.id,
      typeId: type.id,
      startDate: start,
      endDate: end,
      part,
      days,
      daysFirstYear,
      comment,
      approverId,
      status: auto ? "APPROUVEE" : "EN_ATTENTE",
      decidedById: auto && onBehalf ? actor.id : null,
      decidedAt: auto ? new Date() : null,
    },
  });
  if (file) {
    await db.document.create({
      data: { userId: target.id, kind: "JUSTIFICATIF", title: `Justificatif · ${type.name}`, requestId: request.id, filename: file.name.slice(0, 200), mimeType: safeMimeType(file.name), size: file.size, data: encrypt(new Uint8Array(await file.arrayBuffer())), uploadedById: actor.id },
    });
  }

  const when = formatRange(start, end, part);
  const approver = approverId ? await db.user.findUnique({ where: { id: approverId } }) : null;
  if (!auto && approver) {
    await notify(approver.email, `Demande à valider : ${target.name}, ${type.name}`, [`${target.name} demande : ${type.name}, ${when} (${formatDays(days)}).`, comment ? `Commentaire : ${comment}` : "", "Tu peux approuver ou refuser en un clic."].filter(Boolean), "/validations");
  } else if (!type.needsApproval) {
    // Déclaration (arrêt maladie) : le manager et la RH sont prévenus, sans le détail médical.
    const hr = await db.user.findMany({ where: { active: true, role: "RH" }, select: { email: true } });
    for (const to of new Set([approver?.email, ...hr.map((h) => h.email)].filter((e): e is string => Boolean(e)))) {
      await notify(to, `${target.name} est absent·e ${when}`, [`${target.name} a déclaré une absence ${when} (${formatDays(days)}).`], "/calendrier");
    }
  }
  if (onBehalf) await notify(target.email, `Une absence a été posée pour toi : ${type.name}`, [`${actor.name} (RH) a enregistré : ${type.name}, ${when} (${formatDays(days)}).`]);
  await audit(actor.email, "Demande d'absence", `${target.email} · ${type.name} · ${ymd(start)} → ${ymd(end)} · ${days} j`);
  refresh();
  return { ok: true, celebrate: true, message: auto ? "C'est enregistré." : `Demande envoyée à ${approver?.name ?? "ton manager"}.` };
}

export async function cancelRequest(id: string): Promise<Result> {
  const actor = await requireUser();
  const request = await db.leaveRequest.findUnique({ where: { id }, include: { type: true, user: true, approver: true } });
  if (!request || (request.userId !== actor.id && !isHR(actor))) return fail("Demande introuvable.");
  if (request.status !== "EN_ATTENTE" && request.status !== "APPROUVEE") return fail("Cette demande est déjà close.");
  if (request.startDate <= today() && !isHR(actor)) return fail("Cette absence a déjà commencé : demande à la RH de la corriger.");
  await db.leaveRequest.update({ where: { id }, data: { status: "ANNULEE", decidedAt: new Date() } });
  const when = formatRange(request.startDate, request.endDate, request.part);
  if (request.approver && request.approver.id !== actor.id) await notify(request.approver.email, `${request.user.name} a annulé une absence`, [`${request.type.name}, ${when} : annulé. Les jours sont recrédités.`], "/calendrier");
  if (request.userId !== actor.id) await notify(request.user.email, "Une de tes absences a été annulée", [`${actor.name} a annulé : ${request.type.name}, ${when}.`]);
  await audit(actor.email, "Annulation d'absence", `${request.user.email} · ${request.type.name} · ${ymd(request.startDate)}`);
  refresh();
  return { ok: true, message: "Absence annulée, les jours sont recrédités." };
}

/** Peut décider : le valideur désigné, un manager au-dessus du salarié, ou la RH. Jamais le salarié lui-même. */
async function canDecide(actor: CurrentUser, ownerId: string, approverId: string | null) {
  if (ownerId === actor.id) return false;
  return approverId === actor.id || isHR(actor) || (await teamOf(actor.id)).includes(ownerId);
}

export async function decideRequest(id: string, approve: boolean, note = ""): Promise<Result> {
  const actor = await requireUser();
  const request = await db.leaveRequest.findUnique({ where: { id }, include: { type: true, user: true } });
  if (!request || !(await canDecide(actor, request.userId, request.approverId))) return fail("Demande introuvable.");
  if (request.status !== "EN_ATTENTE") return fail("Cette demande a déjà reçu une réponse.");
  if (!approve && !note.trim()) return fail("Écris un mot pour expliquer le refus.");
  await db.leaveRequest.update({ where: { id }, data: { status: approve ? "APPROUVEE" : "REFUSEE", decidedById: actor.id, decidedAt: new Date(), decisionNote: note.trim().slice(0, 500) } });
  const when = formatRange(request.startDate, request.endDate, request.part);
  await notify(request.user.email, approve ? `Validé : ${request.type.name}, ${when}` : `Refusé : ${request.type.name}, ${when}`, [approve ? `${actor.name} a validé ta demande : ${request.type.name}, ${when} (${formatDays(Number(request.days))}).` : `${actor.name} a refusé ta demande : ${request.type.name}, ${when}.`, note.trim() ? `Son message : ${note.trim()}` : ""].filter(Boolean));
  await audit(actor.email, approve ? "Validation" : "Refus", `${request.user.email} · ${request.type.name} · ${ymd(request.startDate)}`);
  refresh();
  return { ok: true, celebrate: approve, message: approve ? `Validé. ${request.user.name.split(" ")[0]} est prévenu·e.` : "Demande refusée." };
}

/** Jour férié travaillé : le salarié le déclare, son manager valide, un jour de congé s'ajoute. */
export async function declareHolidayWorked(form: FormData): Promise<Result> {
  const actor = await requireUser();
  const date = parseYmd(text(form, "date"));
  if (!date) return fail("Choisis le jour férié travaillé.");
  if (date > addDays(today(), 31)) return fail("Déclare le jour férié une fois travaillé, ou dans le mois qui précède.");
  const holiday = await db.holiday.findUnique({ where: { date } });
  if (!holiday) return fail("Cette date n'est pas un jour férié enregistré.");
  if (await db.credit.findFirst({ where: { userId: actor.id, kind: "FERIE_TRAVAILLE", workedDate: date, status: { in: ["EN_ATTENTE", "APPROUVEE"] } } })) return fail("Tu as déjà déclaré ce jour férié.");
  const half = text(form, "half") === "1";
  const auto = actor.policy === "DIRECTION" || !actor.managerId;
  await db.credit.create({
    data: { userId: actor.id, counter: "CONGES", kind: "FERIE_TRAVAILLE", year: date.getUTCFullYear(), days: half ? 0.5 : 1, reason: `${holiday.name} travaillé${text(form, "comment") ? ` · ${text(form, "comment").slice(0, 200)}` : ""}`, workedDate: date, status: auto ? "APPROUVEE" : "EN_ATTENTE", approverId: actor.managerId, decidedAt: auto ? new Date() : null },
  });
  if (!auto) {
    const manager = await db.user.findUnique({ where: { id: actor.managerId! } });
    await notify(manager?.email, `Jour férié travaillé à valider : ${actor.name}`, [`${actor.name} déclare avoir travaillé le ${formatRange(date, date)} (${holiday.name}).`, `Si tu valides, ${half ? "une demi-journée" : "un jour"} de congé s'ajoute à son solde.`], "/validations");
  }
  refresh();
  return { ok: true, celebrate: true, message: auto ? "Jour ajouté à ton solde." : "Déclaration envoyée à ton manager." };
}

export async function decideCredit(id: string, approve: boolean): Promise<Result> {
  const actor = await requireUser();
  const credit = await db.credit.findUnique({ where: { id }, include: { user: true } });
  if (!credit || !(await canDecide(actor, credit.userId, credit.approverId))) return fail("Déclaration introuvable.");
  if (credit.status !== "EN_ATTENTE") return fail("Cette déclaration a déjà reçu une réponse.");
  await db.credit.update({ where: { id }, data: { status: approve ? "APPROUVEE" : "REFUSEE", decidedAt: new Date(), approverId: actor.id } });
  await notify(credit.user.email, approve ? "Jour férié travaillé : validé" : "Jour férié travaillé : refusé", [approve ? `${actor.name} a validé : ${formatDays(Number(credit.days))} de congé en plus (${credit.reason}).` : `${actor.name} n'a pas validé ta déclaration (${credit.reason}).`]);
  refresh();
  return { ok: true, celebrate: approve, message: approve ? "Validé, le jour est ajouté." : "Déclaration refusée." };
}

/** Coordonnées que chacun remplit pour lui-même. */
export async function saveProfile(form: FormData): Promise<Result> {
  const actor = await requireUser();
  const birth = text(form, "birthDate");
  const birthDate = birth ? parseYmd(birth) : null;
  if (birth && (!birthDate || birthDate > today() || birthDate.getUTCFullYear() < 1930)) return fail("Date de naissance invalide.");
  const phone = text(form, "phone").slice(0, 40);
  const emergencyPhone = text(form, "emergencyPhone").slice(0, 40);
  if ([phone, emergencyPhone].some((p) => p && !/^[+0-9 ().-]{6,}$/.test(p))) return fail("Numéro de téléphone invalide.");
  const personalEmail = text(form, "personalEmail").toLowerCase().slice(0, 120);
  if (personalEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(personalEmail)) return fail("E-mail personnel invalide.");
  const bloodGroup = text(form, "bloodGroup");
  if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) return fail("Groupe sanguin invalide.");
  const gender = text(form, "gender");
  if (gender && !GENDERS.includes(gender)) return fail("Genre invalide.");
  // Un champ chiffré devenu illisible (clé changée) s'affiche vide : on ne l'écrase pas par ce vide.
  const keep = (stored: string, value: string) => (stored.startsWith("enc:") && !unseal(stored) && !value ? stored : seal(value));
  await db.user.update({
    where: { id: actor.id },
    data: { phone: keep(actor.phone, phone), address: keep(actor.address, text(form, "address").slice(0, 300)), birthDate, ...Object.fromEntries(FUN_FACTS.map((f) => [f.key, text(form, f.key).slice(0, 200)])), emergencyName: keep(actor.emergencyName, text(form, "emergencyName").slice(0, 120)), emergencyPhone: keep(actor.emergencyPhone, emergencyPhone), personalEmail: keep(actor.personalEmail, personalEmail), bloodGroup: keep(actor.bloodGroup, bloodGroup), gender: keep(actor.gender, gender), nationality: keep(actor.nationality, text(form, "nationality").slice(0, 60)), idNumber: keep(actor.idNumber, text(form, "idNumber").slice(0, 40)), medicalNotes: keep(actor.medicalNotes, text(form, "medicalNotes").slice(0, 500)), emergencyOther: keep(actor.emergencyOther, text(form, "emergencyOther").slice(0, 160)) },
  });
  refresh();
  return { ok: true, message: "Profil enregistré." };
}

/* ---------------------------------------------------------------- Notes de frais */

/** Adresses de la Finance, ou des administrateurs tant que personne n'a l'accès Finance. */
async function financeEmails(except?: string) {
  const finance = await db.user.findMany({ where: { active: true, finance: true }, select: { email: true } });
  const list = finance.length ? finance : await db.user.findMany({ where: { active: true, role: "ADMIN" }, select: { email: true } });
  return list.map((u) => u.email).filter((e) => e !== except);
}

/** Peut valider une note de frais : le manager désigné, un manager au-dessus, ou un administrateur. Jamais son auteur. */
async function canDecideExpense(actor: CurrentUser, ownerId: string, approverId: string | null) {
  if (ownerId === actor.id) return false;
  return approverId === actor.id || actor.role === "ADMIN" || (await teamOf(actor.id)).includes(ownerId);
}

/** Chacun dépose sa note de frais avec son justificatif. Elle part chez son manager, puis à la Finance. */
export async function createExpense(form: FormData): Promise<Result> {
  const actor = await requireUser();
  const date = parseYmd(text(form, "date"));
  if (!date) return fail("Indique le jour de la dépense.");
  if (date > today()) return fail("Le jour de la dépense ne peut pas être dans le futur.");
  if (date < addDays(today(), -366)) return fail("Cette dépense a plus d'un an : vois directement avec la Finance.");
  const typed = text(form, "amount").replace(/\s/g, "");
  // « 12,500 » voudrait dire 12 500 à l'anglaise mais serait lu 12,50 : on demande de l'écrire sans séparateur.
  if (/^\d{1,3}(,\d{3})+$/.test(typed)) return fail("Écris le montant sans séparateur de milliers : 12500 ou 12500,50.");
  const amount = Math.round(Number(typed.replace(",", ".")) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return fail("Indique le montant payé, par exemple 1250,50.");
  const currency = CURRENCIES.find((c) => c.code === text(form, "currency"))?.code ?? "MUR";
  const category = CATEGORIES.find((c) => c === text(form, "category"));
  if (!category) return fail("Choisis une catégorie.");
  const description = text(form, "description").slice(0, 300);
  if (description.length < 3) return fail("Décris la dépense en quelques mots (ex. taxi aéroport, déjeuner fournisseur).");
  const file = getFile(form, "file");
  if (!file) return fail("Joins le justificatif : photo du ticket ou facture en PDF.");
  const problem = await validateFile(file);
  if (problem) return fail(problem);

  const approverId = actor.managerId;
  // La direction, ou une personne sans manager, n'a pas de validation : la note part directement à la Finance.
  const auto = actor.policy === "DIRECTION" || !approverId;
  await db.expense.create({
    data: { userId: actor.id, date, amount, currency, category, description, approverId, status: auto ? "VALIDEE" : "EN_ATTENTE", decidedAt: auto ? new Date() : null, filename: file.name.slice(0, 200), mimeType: safeMimeType(file.name), size: file.size, data: encrypt(new Uint8Array(await file.arrayBuffer())) },
  });
  const what = `${formatAmount(amount, currency)} · ${category} · ${description}`;
  const approver = approverId ? await db.user.findUnique({ where: { id: approverId } }) : null;
  if (!auto && approver) await notify(approver.email, `Note de frais à valider : ${actor.name}`, [`${actor.name} a déposé une note de frais du ${formatDate(date)} : ${what}.`, "Le justificatif est joint. Tu peux valider ou refuser."], "/validations");
  else for (const to of await financeEmails(actor.email)) await notify(to, `Note de frais à rembourser : ${actor.name}`, [`${actor.name} a déposé une note de frais du ${formatDate(date)} : ${what}.`], "/frais?vue=finance");
  await audit(actor.email, "Note de frais déposée", `${ymd(date)} · ${formatAmount(amount, currency)} · ${category}`);
  refresh();
  return { ok: true, celebrate: true, message: auto ? "Note de frais envoyée à la Finance." : `Note de frais envoyée à ${approver?.name ?? "ton manager"}.` };
}

export async function cancelExpense(id: string): Promise<Result> {
  const actor = await requireUser();
  const expense = await db.expense.findUnique({ where: { id }, select: { userId: true, status: true } });
  if (!expense || expense.userId !== actor.id) return fail("Note de frais introuvable.");
  if (expense.status !== "EN_ATTENTE") return fail("Cette note a déjà reçu une réponse : vois avec ton manager ou la Finance.");
  await db.expense.update({ where: { id }, data: { status: "ANNULEE" } });
  refresh();
  return { ok: true, message: "Note de frais annulée." };
}

export async function decideExpense(id: string, approve: boolean, note = ""): Promise<Result> {
  const actor = await requireUser();
  const expense = await db.expense.findUnique({ where: { id }, select: { id: true, userId: true, approverId: true, status: true, date: true, amount: true, currency: true, category: true, description: true, user: { select: { name: true, email: true } } } });
  if (!expense || !(await canDecideExpense(actor, expense.userId, expense.approverId))) return fail("Note de frais introuvable.");
  if (expense.status !== "EN_ATTENTE") return fail("Cette note a déjà reçu une réponse.");
  if (!approve && !note.trim()) return fail("Écris un mot pour expliquer le refus.");
  await db.expense.update({ where: { id }, data: { status: approve ? "VALIDEE" : "REFUSEE", decidedById: actor.id, decidedAt: new Date(), decisionNote: note.trim().slice(0, 500) } });
  const what = `${formatAmount(expense.amount, expense.currency)} · ${expense.category} · ${expense.description}`;
  await notify(expense.user.email, approve ? "Note de frais validée" : "Note de frais refusée", [approve ? `${actor.name} a validé ta note de frais du ${formatDate(expense.date)} (${what}). Elle part à la Finance pour remboursement.` : `${actor.name} a refusé ta note de frais du ${formatDate(expense.date)} (${what}).`, note.trim() ? `Son message : ${note.trim()}` : ""].filter(Boolean), "/frais");
  if (approve) for (const to of await financeEmails(actor.email)) await notify(to, `Note de frais à rembourser : ${expense.user.name}`, [`${actor.name} a validé la note de frais de ${expense.user.name} du ${formatDate(expense.date)} : ${what}.`], "/frais?vue=finance");
  await audit(actor.email, approve ? "Note de frais validée" : "Note de frais refusée", `${expense.user.email} · ${ymd(expense.date)} · ${formatAmount(expense.amount, expense.currency)}`);
  refresh();
  return { ok: true, celebrate: approve, message: approve ? `Validé. La note part à la Finance.` : "Note de frais refusée." };
}

/** La Finance marque une ou plusieurs notes validées comme remboursées. */
export async function payExpenses(ids: string[]): Promise<Result> {
  const actor = await requireUser();
  if (!isFinance(actor)) return fail("Réservé à la Finance.");
  const expenses = await db.expense.findMany({ where: { id: { in: ids.slice(0, 200) }, status: "VALIDEE" }, select: { id: true, amount: true, currency: true, date: true, category: true, user: { select: { id: true, name: true, email: true } } } });
  if (!expenses.length) return fail("Aucune note à rembourser dans cette sélection.");
  await db.expense.updateMany({ where: { id: { in: expenses.map((e) => e.id) }, status: "VALIDEE" }, data: { status: "REMBOURSEE", paidById: actor.id, paidAt: new Date() } });
  // Un seul message par salarié, même pour plusieurs notes.
  for (const owner of new Map(expenses.map((e) => [e.user.id, e.user])).values()) {
    const own = expenses.filter((e) => e.user.id === owner.id);
    await notify(owner.email, own.length === 1 ? "Note de frais remboursée" : `${own.length} notes de frais remboursées`, own.map((e) => `Remboursé : ${formatAmount(e.amount, e.currency)} · ${e.category} · dépense du ${formatDate(e.date)}.`), "/frais");
  }
  await audit(actor.email, "Notes de frais remboursées", `${expenses.length} note(s) · ${[...new Set(expenses.map((e) => e.user.email))].join(", ")}`);
  refresh();
  return { ok: true, message: expenses.length === 1 ? "Note marquée remboursée." : `${expenses.length} notes marquées remboursées.` };
}

/** Corrige un clic de trop : la note remboursée redevient « à rembourser ». */
export async function unpayExpense(id: string): Promise<Result> {
  const actor = await requireUser();
  if (!isFinance(actor)) return fail("Réservé à la Finance.");
  const { count } = await db.expense.updateMany({ where: { id, status: "REMBOURSEE" }, data: { status: "VALIDEE", paidById: null, paidAt: null } });
  if (!count) return fail("Note de frais introuvable.");
  await audit(actor.email, "Remboursement annulé", id);
  refresh();
  return { ok: true, message: "La note est de nouveau à rembourser." };
}

/* ---------------------------------------------------------------- RH */

export async function addAdjustment(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const userId = text(form, "userId");
  const days = Number(text(form, "days").replace(",", "."));
  const year = Number(text(form, "year"));
  const reason = text(form, "reason");
  const counter = (["CONGES", "MALADIE"].includes(text(form, "counter")) ? text(form, "counter") : "CONGES") as Counter;
  const kind = text(form, "kind") === "REPORT" ? "REPORT" : "AJUSTEMENT";
  if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 200 || (days * 2) % 1 !== 0) return fail("Indique un nombre de jours, par demi-journée (ex. 1, -0,5).");
  if (!Number.isInteger(year) || year < 2015 || year > 2100) return fail("Année invalide.");
  if (reason.length < 3) return fail("Le motif est obligatoire : le salarié le verra.");
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return fail("Salarié introuvable.");
  if (userId === actor.id && actor.role !== "ADMIN") return fail("Tu ne peux pas ajuster ton propre solde : demande à un administrateur.");
  await db.credit.create({ data: { userId, counter, kind, year, days, reason: reason.slice(0, 300), status: "APPROUVEE", approverId: actor.id, decidedAt: new Date() } });
  if (counter === "CONGES") await notify(user.email, "Ton solde de congés a été ajusté", [`${actor.name} (RH) a ${days > 0 ? "ajouté" : "retiré"} ${formatDays(Math.abs(days))} sur ${year}.`, `Motif : ${reason}`]);
  await audit(actor.email, "Ajustement de solde", `${user.email} · ${counter} · ${year} · ${days} j · ${reason}`);
  refresh();
  return { ok: true, message: "Ajustement enregistré." };
}

export async function saveEmployee(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const id = text(form, "id");
  const email = text(form, "email").toLowerCase();
  const name = text(form, "name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Adresse e-mail invalide.");
  if (name.length < 2) return fail("Le nom est obligatoire.");
  const startDate = text(form, "startDate") ? parseYmd(text(form, "startDate")) : null;
  const endDate = text(form, "endDate") ? parseYmd(text(form, "endDate")) : null;
  if ((text(form, "startDate") && !startDate) || (text(form, "endDate") && !endDate)) return fail("Date invalide.");
  if (startDate && endDate && endDate < startDate) return fail("La date de sortie est avant la date d'entrée.");
  const managerId = text(form, "managerId") || null;
  if (id && managerId) {
    if (managerId === id) return fail("Une personne ne peut pas être son propre manager.");
    if ((await teamOf(id)).includes(managerId)) return fail("Ce manager fait partie de l'équipe de cette personne : l'organigramme tournerait en rond.");
  }
  const teamName = text(form, "team");
  const team = teamName ? await db.team.upsert({ where: { name: teamName }, update: {}, create: { name: teamName } }) : null;
  const policy = (["STANDARD", "STAGIAIRE", "DIRECTION"].includes(text(form, "policy")) ? text(form, "policy") : "STANDARD") as Policy;
  // La case « Compte actif » est doublée d'un champ caché « off » : le compte reste actif dès que la case est cochée.
  // (Lire seulement la première valeur désactivait le compte à chaque enregistrement.)
  const active = !form.has("active") || form.getAll("active").includes("on");
  if (id === actor.id && !active) return fail("Tu ne peux pas désactiver ton propre compte.");
  const data = { email, name, jobTitle: text(form, "jobTitle").slice(0, 120), teamId: team?.id ?? null, managerId, policy, startDate, endDate, wraCovered: form.get("wraCovered") === "on", active };
  // Seul un administrateur peut donner ou retirer des droits RH ou administrateur.
  const role = actor.role === "ADMIN" && ["ADMIN", "RH", "SALARIE"].includes(text(form, "role")) ? { role: text(form, "role") as Role } : {};
  // Même chose pour l'accès Finance. Le champ caché « financeField » dit que la case était bien dans le formulaire.
  const finance = actor.role === "ADMIN" && form.has("financeField") ? { finance: form.get("finance") === "on" } : {};
  const other = await db.user.findUnique({ where: { email } });
  if (other && other.id !== id) return fail("Cette adresse e-mail est déjà utilisée.");
  const current = id ? await db.user.findUnique({ where: { id } }) : null;
  if (id && !current) return fail("Salarié introuvable.");
  if (current?.role === "ADMIN" && actor.role !== "ADMIN") return fail("Seul un administrateur peut modifier la fiche d'un administrateur.");
  // Changer sa propre adresse couperait sa session et son accès : c'est un autre administrateur qui le fait.
  if (current && id === actor.id && email !== current.email) return fail("Tu ne peux pas changer ta propre adresse e-mail : demande à un autre administrateur.");
  // La RH ne choisit pas elle-même son manager ni son régime de congés.
  if (current && id === actor.id && actor.role !== "ADMIN" && (policy !== current.policy || managerId !== current.managerId)) return fail("Tu ne peux pas changer ton propre manager ni ton régime de congés : demande à un administrateur.");
  if (id) {
    if (id === actor.id && "role" in role && role.role !== "ADMIN") return fail("Tu ne peux pas retirer tes propres droits d'administrateur.");
    await db.user.update({ where: { id }, data: { ...data, ...role, ...finance } });
  } else {
    await db.user.create({ data: { ...data, ...role, ...finance } });
    // Mot de bienvenue : la personne sait qu'elle peut se connecter avec son compte Google BMS et compléter son profil.
    await notify(email, "Bienvenue sur BMS Team", [
      `Bonjour ${name.split(" ")[0]},`,
      `${actor.name} vient de créer ton espace sur BMS Team, l'outil de l'équipe pour les congés, le télétravail et les notes de frais.`,
      "Connecte-toi avec ton compte Google BMS, puis complète ton profil : téléphone, personne à prévenir en cas d'urgence, photo, et quelques faits insolites si le cœur t'en dit.",
      ...(startDate && startDate > today() ? [`Ton premier jour est prévu le ${formatDate(startDate)}. À très vite !`] : []),
    ], "/profil");
  }
  await audit(actor.email, id ? "Fiche salarié modifiée" : "Salarié ajouté", email);
  refresh();
  return { ok: true, message: endDate ? "Enregistré. Les droits à congés et à télétravail sont recalculés jusqu'à la date de sortie." : "Enregistré." };
}

export async function uploadDocument(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const user = await db.user.findUnique({ where: { id: text(form, "userId") } });
  const file = getFile(form, "file");
  if (!user) return fail("Salarié introuvable.");
  if (!file) return fail("Choisis un fichier.");
  const problem = await validateFile(file);
  if (problem) return fail(problem);
  const kind = (["CONTRAT", "AVENANT", "AUTRE"].includes(text(form, "kind")) ? text(form, "kind") : "AUTRE") as DocKind;
  // Un même fichier déposé deux fois (lot relancé) n'est rangé qu'une fois.
  if (await db.document.findFirst({ where: { userId: user.id, filename: file.name.slice(0, 200), size: file.size }, select: { id: true } })) return { ok: true, message: "Ce document était déjà rangé." };
  await db.document.create({ data: { published: form.get("hold") !== "1", userId: user.id, kind, title: text(form, "title").slice(0, 120) || file.name, filename: file.name.slice(0, 200), mimeType: safeMimeType(file.name), size: file.size, data: encrypt(new Uint8Array(await file.arrayBuffer())), uploadedById: actor.id } });
  await audit(actor.email, "Document ajouté", `${user.email} · ${kind} · ${file.name}`);
  refresh();
  return { ok: true, message: "Document ajouté." };
}

export async function deleteDocument(id: string): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const doc = await db.document.findUnique({ where: { id }, select: { filename: true, user: { select: { email: true } } } });
  if (!doc) return fail("Document introuvable.");
  await db.document.delete({ where: { id } });
  await audit(actor.email, "Document supprimé", `${doc.user.email} · ${doc.filename}`);
  refresh();
  return { ok: true, message: "Document supprimé." };
}

/** Après vérification, la RH rend visibles au salarié les documents déposés en lot. Sans identifiant : tous. */
export async function publishDocuments(id?: string): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const { count } = await db.document.updateMany({ where: { published: false, ...(id ? { id } : {}) }, data: { published: true } });
  await audit(actor.email, "Documents rendus visibles", `${count} document(s)`);
  refresh();
  return { ok: true, message: count === 1 ? "Document visible par le salarié." : `${count} documents visibles par leurs salariés.` };
}

/** Corrige une erreur d'affectation : le document passe à un autre salarié, et reste à vérifier. */
export async function moveDocument(id: string, userId: string): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const [doc, user] = await Promise.all([db.document.findUnique({ where: { id }, select: { filename: true, kind: true } }), db.user.findUnique({ where: { id: userId }, select: { email: true } })]);
  if (!doc || !user || doc.kind === "JUSTIFICATIF") return fail("Document ou salarié introuvable.");
  await db.document.update({ where: { id }, data: { userId, published: false } });
  await audit(actor.email, "Document réaffecté", `${doc.filename} → ${user.email}`);
  refresh();
  return { ok: true, message: "Document déplacé. Il reste à vérifier." };
}

/* ---------------------------------------------------------------- Administration */

export async function saveSettings(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  for (const key of Object.keys(SETTING_DEFAULTS) as SettingKey[]) {
    if (!form.has(key) && key !== "lastWednesdayOff" && key !== "mailEnabled") continue;
    const raw = key === "lastWednesdayOff" || key === "mailEnabled" ? (form.get(key) === "on" ? "1" : "0") : text(form, key).replace(",", ".");
    if (key !== "lastWednesdayOff" && key !== "mailEnabled" && (!Number.isFinite(Number(raw)) || Number(raw) < 0 || raw === "")) return fail("Chaque réglage doit être un nombre positif.");
    await db.setting.upsert({ where: { key }, update: { value: raw }, create: { key, value: raw } });
  }
  await audit(actor.email, "Réglages modifiés");
  refresh();
  return { ok: true, message: "Réglages enregistrés." };
}

export async function saveHoliday(form: FormData): Promise<Result> {
  await requireUser(["ADMIN"]);
  const date = parseYmd(text(form, "date"));
  const name = text(form, "name");
  if (!date || name.length < 2) return fail("Indique la date et le nom du jour férié.");
  await db.holiday.upsert({ where: { date }, update: { name }, create: { date, name } });
  refresh();
  return { ok: true, message: "Jour férié enregistré." };
}

export async function deleteHoliday(id: string): Promise<Result> {
  await requireUser(["ADMIN"]);
  await db.holiday.deleteMany({ where: { id } });
  refresh();
  return { ok: true, message: "Jour férié supprimé." };
}

export async function saveLeaveType(form: FormData): Promise<Result> {
  await requireUser(["ADMIN"]);
  const id = text(form, "id");
  const name = text(form, "name");
  const color = /^#[0-9a-f]{6}$/i.test(text(form, "color")) ? text(form, "color") : "#4a2260";
  if (name.length < 2) return fail("Le nom est obligatoire.");
  await db.leaveType.update({ where: { id }, data: { name, color, active: form.get("active") === "on", attachment: form.get("attachment") === "on" } });
  refresh();
  return { ok: true, message: "Type d'absence enregistré." };
}

// ------------------------------------------------------------------ Photos de profil

/** Dépose une photo : la sienne, ou celle d'un salarié quand c'est la RH. */
export async function savePhoto(form: FormData): Promise<Result> {
  const actor = await requireUser();
  const userId = text(form, "userId") || actor.id;
  if (userId !== actor.id && !isHR(actor)) return fail("Tu ne peux changer que ta propre photo.");
  if (userId !== actor.id && !(await db.user.findUnique({ where: { id: userId }, select: { id: true } }))) return fail("Salarié introuvable.");
  const file = getFile(form, "photo");
  if (!file) return fail("Choisis une photo.");
  if (file.size > MAX_PHOTO_SIZE) return fail("La photo dépasse 3 Mo.");
  const data = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffImage(data);
  if (!mimeType) return fail("Formats acceptés : JPG, PNG ou WebP.");
  await db.photo.upsert({ where: { userId }, create: { userId, mimeType, data, source: "MANUEL" }, update: { mimeType, data, source: "MANUEL", label: "" } });
  refresh();
  return { ok: true, message: "Photo enregistrée." };
}

export async function removePhoto(userId: string): Promise<Result> {
  const actor = await requireUser();
  if (typeof userId !== "string") return fail("Photo introuvable.");
  if (userId !== actor.id && !isHR(actor)) return fail("Tu ne peux retirer que ta propre photo.");
  await db.photo.deleteMany({ where: { userId } });
  refresh();
  return { ok: true, message: "Photo retirée." };
}

const MAX_PAGE_SIZE = 6 * 1024 * 1024;

async function download(url: string, hosts: string[]) {
  // Chaque adresse, y compris après une redirection, doit rester en https et sur un site autorisé.
  let target = new URL(url);
  let res: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    if (target.protocol !== "https:" && !(process.env.TEAM_PAGE_URL && process.env.NODE_ENV !== "production")) throw new Error("adresse refusée");
    if (!hosts.includes(target.hostname)) throw new Error("adresse refusée");
    res = await fetch(target, { headers: { "User-Agent": "Mozilla/5.0 (compatible; BMS-Team)" }, signal: AbortSignal.timeout(20_000), redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) break;
    target = new URL(next, target);
    res = null;
  }
  if (!res) throw new Error("trop de redirections");
  if (!res.ok) throw new Error(`réponse ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_PAGE_SIZE) throw new Error("fichier trop lourd");
  // Lecture plafonnée : une réponse énorme est abandonnée en route au lieu de remplir la mémoire.
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (res.body) {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_PAGE_SIZE) throw new Error("fichier trop lourd");
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Reprend les portraits de la page équipe du site web. Chaque photo est copiée ici puis rattachée au salarié
 * du même prénom (départagé par l'équipe et le poste). Au moindre doute, elle attend d'être associée à la main.
 * Une photo déposée à la main n'est jamais remplacée.
 */
export async function importSitePhotos(): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  const page = new URL(TEAM_PAGE_URL);
  const hosts = [page.hostname, "cdn.shopify.com"];
  let portraits;
  try {
    portraits = parseTeamPage((await download(TEAM_PAGE_URL, hosts)).toString("utf8"));
  } catch (e) {
    return fail(`Impossible de lire la page du site (${e instanceof Error ? e.message : "erreur"}).`);
  }
  if (!portraits.length) return fail("Aucun portrait trouvé sur la page du site : sa mise en page a peut-être changé.");

  const people = await db.user.findMany({ where: { active: true }, select: { id: true, name: true, jobTitle: true, team: { select: { name: true } }, photo: { select: { source: true } } } });
  const candidates: Candidate[] = people.map((p) => ({ id: p.id, name: p.name, jobTitle: p.jobTitle, team: p.team?.name ?? "" }));
  const manual = new Set(people.filter((p) => p.photo?.source === "MANUEL").map((p) => p.id));
  // Une photo associée à la main garde son étiquette : à la reprise suivante, elle retrouve la même personne.
  const remembered = new Map((await db.photo.findMany({ where: { userId: { not: null }, label: { not: "" } }, select: { label: true, userId: true } })).map((r) => [r.label, r.userId!]));
  await db.photo.deleteMany({ where: { userId: null } });

  const taken = new Set<string>();
  let linked = 0;
  let waiting = 0;
  let failed = 0;
  let kept = 0;
  const queue = [...portraits];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try {
        const label = [p.name, p.job, p.team].filter(Boolean).join(" · ");
        const match = matchPortrait(p, candidates) ?? candidates.find((c) => c.id === remembered.get(label)) ?? null;
        if (match && manual.has(match.id)) {
          kept++;
          continue;
        }
        const sized = `${p.url}${p.url.includes("?") ? "&" : "?"}width=480`;
        const data = await download(new URL(sized, page).toString(), hosts).catch(() => download(new URL(p.url, page).toString(), hosts));
        const mimeType = sniffImage(data);
        if (!mimeType) throw new Error("format inconnu");
        if (match && !taken.has(match.id)) {
          taken.add(match.id);
          await db.photo.upsert({ where: { userId: match.id }, create: { userId: match.id, mimeType, data, source: "SITE", label }, update: { mimeType, data, source: "SITE", label } });
          linked++;
        } else {
          await db.photo.create({ data: { mimeType, data, source: "SITE", label } });
          waiting++;
        }
      } catch {
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  await audit(actor.email, "Reprise des photos du site", `${linked} associées · ${waiting} à associer · ${failed} en échec`);
  refresh();
  return { ok: true, message: `${linked} photo${linked > 1 ? "s" : ""} associée${linked > 1 ? "s" : ""}, ${waiting} à associer à la main${kept ? `, ${kept} conservée${kept > 1 ? "s" : ""} (déposées à la main)` : ""}${failed ? `, ${failed} en échec` : ""}.` };
}

/** Rattache à la main une photo du site restée sans propriétaire. */
export async function assignPhoto(form: FormData): Promise<Result> {
  await requireUser(["ADMIN"]);
  const userId = text(form, "userId");
  const photo = await db.photo.findFirst({ where: { id: text(form, "photoId"), userId: null } });
  if (!photo) return fail("Cette photo n'est plus en attente.");
  if (!(await db.user.findUnique({ where: { id: userId } }))) return fail("Choisis la personne.");
  await db.$transaction([db.photo.deleteMany({ where: { userId } }), db.photo.update({ where: { id: photo.id }, data: { userId } })]);
  refresh();
  return { ok: true, message: "Photo associée." };
}

export async function discardPhoto(photoId: string): Promise<Result> {
  await requireUser(["ADMIN"]);
  if (typeof photoId !== "string") return fail("Photo introuvable.");
  await db.photo.deleteMany({ where: { id: photoId, userId: null } });
  refresh();
  return { ok: true, message: "Photo écartée." };
}

/** Ouvre ou ferme l'outil aux salariés. Fermé, seuls les administrateurs peuvent se connecter. */
export async function setAccessOpen(open: boolean): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  await db.setting.upsert({ where: { key: "accessOpen" }, create: { key: "accessOpen", value: open ? "1" : "0" }, update: { value: open ? "1" : "0" } });
  await audit(actor.email, open ? "Outil ouvert aux salariés" : "Outil fermé aux salariés", "");
  refresh();
  return { ok: true, message: open ? "L'outil est ouvert à tous les salariés." : "L'outil est fermé : seuls les administrateurs peuvent se connecter." };
}

/** Droits d'une personne dans l'outil (administrateur, RH, accès Finance), réglés par un administrateur. */
export async function setAccess(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  const id = text(form, "id");
  const role = text(form, "role");
  if (!["ADMIN", "RH", "SALARIE"].includes(role)) return fail("Choisis un niveau de droits.");
  const person = await db.user.findUnique({ where: { id } });
  if (!person) return fail("Choisis une personne.");
  if (id === actor.id && role !== "ADMIN") return fail("Tu ne peux pas retirer tes propres droits d'administrateur.");
  const finance = form.get("finance") === "on";
  await db.user.update({ where: { id }, data: { role: role as Role, finance } });
  await audit(actor.email, "Droits d'accès", `${person.email} · ${role === "ADMIN" ? "administrateur" : role === "RH" ? "RH" : "salarié"}${finance ? " · accès Finance" : ""}`);
  refresh();
  return { ok: true, message: `Droits de ${person.name} enregistrés.` };
}

/** Reprise des données Factorial par un administrateur. Le fichier est lu puis oublié : il n'est jamais enregistré. */
export async function importFromFactorial(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  const file = getFile(form, "file");
  if (!file) return fail("Choisis le classeur exporté de Factorial.");
  if (file.size > 8 * 1024 * 1024 || !file.name.toLowerCase().endsWith(".xlsx")) return fail("Le fichier doit être un classeur .xlsx de moins de 8 Mo.");
  const stamp = text(form, "stamp");
  const dataDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(stamp) ? new Date(`${stamp}:00+04:00`) : new Date();
  if (Number.isNaN(dataDate.getTime()) || dataDate > new Date(Date.now() + 3_600_000)) return fail("La date de l'export est invalide.");
  try {
    const report = await importFactorial(Buffer.from(await file.arrayBuffer()), { dataDate, actor: actor.email });
    refresh();
    return { ok: true, celebrate: true, message: `Reprise terminée : ${report.employees} salariés, ${report.absences} absences, ${report.balances} soldes.` };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "La reprise a échoué. Rien n'a été modifié.");
  }
}


/** Remettre le totem d'une valeur à une ou plusieurs personnes. Réservé aux administrateurs (la direction). */
export async function giveTotem(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  const value = KUDO_KINDS.find((v) => v.key === text(form, "value"));
  if (!value) return fail("Choisis une valeur.");
  const ids = [...new Set(form.getAll("toId").map(String))].slice(0, 30);
  if (!ids.length) return fail("Choisis au moins une personne.");
  const people = await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true, name: true } });
  if (people.length !== ids.length) return fail("Une des personnes est introuvable.");
  const givenAt = new Date();
  await db.totem.createMany({ data: people.map((p) => ({ value: value.key, toId: p.id, byId: actor.id, note: text(form, "note").replace(/\s+/g, " ").slice(0, 240), givenAt })) });
  await audit(actor.email, "Totem remis", `${value.label} : ${people.map((p) => p.name).join(", ")}`);
  refresh();
  return { ok: true, message: `Totem ${value.label} remis.`, celebrate: true };
}

/** Annuler la dernière remise d'un totem (erreur de saisie). Le totem revient aux précédents détenteurs. */
export async function undoTotem(value: string): Promise<Result> {
  const actor = await requireUser(["ADMIN"]);
  if (typeof value !== "string") return fail("Totem introuvable.");
  const last = await db.totem.findFirst({ where: { value }, orderBy: { givenAt: "desc" }, select: { givenAt: true } });
  if (!last) return fail("Ce totem n'a pas encore été remis.");
  await db.totem.deleteMany({ where: { value, givenAt: last.givenAt } });
  await audit(actor.email, "Remise de totem annulée", KUDO_KINDS.find((v) => v.key === value)?.label ?? value);
  refresh();
  return { ok: true, message: "Dernière remise annulée." };
}

/** « Devine qui ? » : un seul pari par personne et par semaine, sur l'un des noms proposés. */
export async function guessWho(pickId: string): Promise<Result> {
  const actor = await requireUser();
  if (typeof pickId !== "string") return fail("Choisis un nom.");
  const week = weekOf(today());
  const round = await db.guessRound.findUnique({ where: { week } });
  if (!round || !round.options.includes(pickId)) return fail("Ce portrait n'est plus en jeu : recharge la page.");
  if (round.starId === actor.id) return fail("C'est toi le portrait mystère : pas de pari cette semaine.");
  if (await db.guess.findUnique({ where: { week_userId: { week, userId: actor.id } } })) return fail("Tu as déjà parié cette semaine.");
  await db.guess.create({ data: { week, userId: actor.id, pickId } });
  refresh();
  return { ok: true, message: "Pari enregistré. Réponse lundi !" };
}

const END_REASONS = ["Démission", "Fin de période d'essai", "Fin de contrat ou de stage", "Rupture d'un commun accord", "Licenciement", "Autre"];

/**
 * Mettre fin au contrat : date de sortie, motif, et reprise de son équipe et de ses validations en attente par quelqu'un d'autre.
 * La personne garde son accès jusqu'à sa date de sortie incluse, puis il se ferme tout seul.
 */
export async function endContract(form: FormData): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  const id = text(form, "id");
  const person = await db.user.findUnique({ where: { id } });
  if (!person) return fail("Salarié introuvable.");
  if (id === actor.id) return fail("Tu ne peux pas mettre fin à ton propre contrat ici : demande à un autre administrateur.");
  if (person.role === "ADMIN" && actor.role !== "ADMIN") return fail("Seul un administrateur peut modifier la fiche d'un administrateur.");
  const endDate = parseYmd(text(form, "endDate"));
  if (!endDate) return fail("Indique la date de fin du contrat.");
  if (person.startDate && endDate < person.startDate) return fail("La date de fin est avant la date d'entrée.");
  const endReason = END_REASONS.find((r) => r === text(form, "endReason"));
  if (!endReason) return fail("Choisis le motif.");
  const heirId = text(form, "heirId");
  const heir = heirId ? await db.user.findFirst({ where: { id: heirId, active: true } }) : null;
  if (heirId && (!heir || heir.id === id || (await teamOf(id)).includes(heir.id))) return fail("Choisis une autre personne pour reprendre l'équipe : pas elle-même, ni quelqu'un de sa propre équipe.");
  const moved = await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { endDate, endReason, endNote: text(form, "endNote").slice(0, 1000) } });
    if (!heir) return 0;
    const reports = await tx.user.updateMany({ where: { managerId: id }, data: { managerId: heir.id } });
    // Les demandes encore en attente chez elle changent de valideur, sauf celles du repreneur lui-même.
    await tx.leaveRequest.updateMany({ where: { approverId: id, status: "EN_ATTENTE", userId: { not: heir.id } }, data: { approverId: heir.id } });
    await tx.credit.updateMany({ where: { approverId: id, status: "EN_ATTENTE", userId: { not: heir.id } }, data: { approverId: heir.id } });
    await tx.expense.updateMany({ where: { approverId: id, status: "EN_ATTENTE", userId: { not: heir.id } }, data: { approverId: heir.id } });
    return reports.count;
  });
  await audit(actor.email, "Fin de contrat enregistrée", `${person.email} · ${ymd(endDate)} · ${endReason}${heir ? ` · équipe reprise par ${heir.email} (${moved})` : ""}`);
  refresh();
  return { ok: true, message: `Fin de contrat enregistrée au ${formatDate(endDate)}.${heir && moved ? ` ${moved} personne${moved > 1 ? "s" : ""} rattachée${moved > 1 ? "s" : ""} à ${heir.name}.` : ""}` };
}

/** Annuler une fin de contrat saisie par erreur. L'équipe déjà réaffectée ne revient pas toute seule. */
export async function cancelEndContract(id: string): Promise<Result> {
  const actor = await requireUser(["ADMIN", "RH"]);
  if (typeof id !== "string") return fail("Salarié introuvable.");
  const person = await db.user.findUnique({ where: { id } });
  if (!person) return fail("Salarié introuvable.");
  if (person.role === "ADMIN" && actor.role !== "ADMIN") return fail("Seul un administrateur peut modifier la fiche d'un administrateur.");
  await db.user.update({ where: { id }, data: { endDate: null, endReason: "", endNote: "" } });
  await audit(actor.email, "Fin de contrat annulée", person.email);
  refresh();
  return { ok: true, message: "Fin de contrat annulée." };
}
