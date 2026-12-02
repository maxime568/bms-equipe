import nodemailer from "nodemailer";
import { db } from "./db";
import { getSettings } from "./settings";

export const smtpConfigured = Boolean(process.env.SMTP_HOST);

/** Vrai seulement si un administrateur a activé l'envoi ET qu'un serveur d'envoi est renseigné. */
export async function mailLive() {
  return smtpConfigured && (await getSettings()).mailEnabled === "1";
}

export function appUrl() {
  return (process.env.NEXTAUTH_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Prépare un message et l'enregistre dans le journal. Il ne part réellement que si l'envoi est activé :
 * par défaut, rien ne sort de l'outil. Une erreur d'envoi ne bloque jamais l'action en cours.
 */
export async function notify(to: string | null | undefined, subject: string, lines: string[], path = "/") {
  // Les comptes de démonstration n'ont pas de vraie boîte : on n'essaie jamais de leur écrire.
  if (!to) return;
  const body = [...lines, "", `Ouvrir BMS Team : ${appUrl()}${path}`].join("\n");
  subject = subject.replace(/[\r\n]+/g, " ").slice(0, 200);
  const log = await db.emailLog.create({ data: { to, subject, body } });
  if (to.endsWith("@demo.local") || !(await mailLive())) return;
  try {
    const port = Number(process.env.SMTP_PORT ?? 587);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    await transport.sendMail({ from: process.env.MAIL_FROM, to, subject, text: body });
    await db.emailLog.update({ where: { id: log.id }, data: { status: "ENVOYE" } });
  } catch (e) {
    await db.emailLog.update({ where: { id: log.id }, data: { status: "ERREUR", error: e instanceof Error ? e.message.slice(0, 500) : String(e) } });
  }
}

export async function audit(actor: string, action: string, detail = "") {
  await db.auditLog.create({ data: { actor, action, detail: detail.slice(0, 500) } });
}
