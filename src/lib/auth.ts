import type { Role, User } from "@prisma/client";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";
import { audit } from "./email";
import { today } from "./rules";

const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN ?? "").toLowerCase();
const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

/**
 * Connexion de démonstration sans Google. Hors développement local, elle n'est
 * active que si DEMO_PASSWORD est défini, et ce mot de passe est alors exigé.
 */
export const demoPasswordRequired = process.env.NODE_ENV === "production" && Boolean(process.env.DEMO_PASSWORD);
export const devLoginEnabled = process.env.DEV_LOGIN === "true" && (process.env.NODE_ENV !== "production" || demoPasswordRequired);
export const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const providers: NextAuthOptions["providers"] = [];

if (googleEnabled) {
  providers.push(GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! }));
}

if (devLoginEnabled) {
  providers.push(
    CredentialsProvider({
      name: "Démo",
      credentials: { email: { label: "Email", type: "email" }, password: { label: "Mot de passe", type: "password" } },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        if (!email) return null;
        if (process.env.NODE_ENV === "production") {
          // En ligne, la démonstration ne donne accès qu'aux comptes fictifs, et elle se ferme d'elle-même
          // dès que la base contient de vrais salariés : ils passent alors tous par Google.
          if (!email.endsWith("@demo.local") || (await hasRealUsers())) return null;
          if (!demoPasswordRequired || credentials?.password !== process.env.DEMO_PASSWORD) return null;
        }
        const user = await db.user.findUnique({ where: { email } });
        if (!user || !user.active) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  );
}

/**
 * L'outil est-il ouvert aux salariés ? Tant qu'un administrateur ne l'a pas ouvert dans Réglages,
 * seuls les administrateurs entrent : le temps de vérifier les données et les documents repris.
 */
export async function accessOpen() {
  return (await db.setting.findUnique({ where: { key: "accessOpen" } }))?.value === "1";
}

/** Vrai dès que la base contient au moins un compte qui n'est pas un compte de démonstration. */
export async function hasRealUsers() {
  return (await db.user.count({ where: { NOT: { email: { endsWith: "@demo.local" } } } })) > 0;
}

export const authOptions: NextAuthOptions = {
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      if ((profile as { email_verified?: boolean } | undefined)?.email_verified === false) return false;
      const email = user.email?.toLowerCase();
      if (!email) return false;
      if (allowedDomain && !email.endsWith(`@${allowedDomain}`)) return false;

      const existing = await db.user.findUnique({ where: { email } });
      // Un administrateur déclaré dans ADMIN_EMAILS ne peut pas se retrouver enfermé dehors :
      // à la connexion, son compte est réactivé et retrouve ses droits.
      if (existing && adminEmails.includes(email)) {
        if (!existing.active || existing.role !== "ADMIN") {
          await db.user.update({ where: { id: existing.id }, data: { active: true, role: "ADMIN" } });
          await audit(email, "Administrateur rétabli à la connexion", "Adresse déclarée dans ADMIN_EMAILS");
        }
        return true;
      }
      // Contrat terminé : l'accès se ferme tout seul le lendemain de la date de sortie.
      if (existing?.endDate && existing.endDate < today()) return false;
      if (existing) return existing.active && (existing.role === "ADMIN" || (await accessOpen()));

      // Seuls les administrateurs déclarés sont créés à leur première connexion ;
      // les salariés sont ajoutés par la RH (ou par la reprise Factorial).
      if (adminEmails.includes(email)) {
        await db.user.create({ data: { email, name: user.name ?? email, role: "ADMIN", policy: "DIRECTION" } });
        return true;
      }
      return false;
    },
  },
};

export type CurrentUser = User;

/** Utilisateur connecté, relu en base à chaque requête : rôle et statut toujours à jour. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active) return null;
  if (user.endDate && user.endDate < today() && !adminEmails.includes(email)) return null;
  // Outil fermé : une session déjà ouverte par un salarié ne donne plus accès à rien.
  if (user.role !== "ADMIN" && !email.endsWith("@demo.local") && !(await accessOpen())) return null;
  return user;
});

export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/");
  return user;
}

/** La RH et les administrateurs voient tous les salariés. */
export const isHR = (user: Pick<User, "role">) => user.role === "ADMIN" || user.role === "RH";

/** Toutes les personnes sous la responsabilité de quelqu'un, directe ou indirecte. */
export const teamOf = cache(async (managerId: string): Promise<string[]> => {
  const all = await db.user.findMany({ where: { active: true }, select: { id: true, managerId: true } });
  const out = new Set<string>();
  let frontier = [managerId];
  while (frontier.length) {
    const next = all.filter((u) => u.managerId && frontier.includes(u.managerId) && !out.has(u.id) && u.id !== managerId).map((u) => u.id);
    next.forEach((id) => out.add(id));
    frontier = next;
  }
  return [...out];
});

/** Personnes dont l'utilisateur peut voir le détail des absences : lui-même, son équipe, ou tout le monde pour la RH. */
export async function visibleUserIds(user: CurrentUser): Promise<string[] | "ALL"> {
  if (isHR(user)) return "ALL";
  return [user.id, ...(await teamOf(user.id))];
}

export async function canSeeDetails(user: CurrentUser, targetId: string) {
  const scope = await visibleUserIds(user);
  return scope === "ALL" || scope.includes(targetId);
}
