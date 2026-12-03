import Link from "next/link";
import { BottomNav, NavLinks, type NavItem } from "@/components/NavLinks";
import { SignOutButton } from "@/components/SessionButtons";
import { Toaster } from "@/components/Toaster";
import { Avatar } from "@/components/ui";
import { isHR, requireUser, teamOf } from "@/lib/auth";
import { db } from "@/lib/db";
import { mailLive } from "@/lib/email";
import { isFinance } from "@/lib/expenses";
import { formatStamp, lastImport } from "@/lib/factorial";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const hr = isHR(user);
  const team = await teamOf(user.id);
  const scope = hr ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] };
  const finance = isFinance(user);
  const [pendingExpenses, toReimburse] = await Promise.all([
    // Notes de frais à valider : par le manager (ou un manager au-dessus), ou par un administrateur en secours.
    db.expense.count({ where: { status: "EN_ATTENTE", userId: { not: user.id }, ...(user.role === "ADMIN" ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] }) } }),
    finance ? db.expense.count({ where: { status: "VALIDEE" } }) : 0,
  ]);
  const [pendingRequests, pendingCredits, live] = await Promise.all([
    db.leaveRequest.count({ where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope } }),
    db.credit.count({ where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope } }),
    hr ? mailLive() : true,
  ]);
  const imported = await lastImport();
  const toValidate = pendingRequests + pendingCredits + pendingExpenses;
  const validates = hr || team.length > 0 || toValidate > 0;

  const items: NavItem[] = [
    { href: "/", label: "Mon espace", short: "Accueil", icon: "home" },
    ...(validates ? [{ href: "/validations", label: "À valider", short: "Valider", icon: "check", count: toValidate } as NavItem] : []),
    { href: "/frais", label: "Notes de frais", short: "Frais", icon: "receipt", count: toReimburse },
    { href: "/calendrier", label: "Calendrier d'équipe", short: "Équipe", icon: "calendar" },
    { href: "/organigramme", label: "Organigramme", short: "Orga", icon: "org" },
    { href: "/profil", label: "Mon profil", short: "Profil", icon: "user" },
    ...(hr ? [{ href: "/rh", label: "Vue RH", short: "RH", icon: "chart" } as NavItem] : []),
    ...(user.role === "ADMIN" ? [{ href: "/parametres", label: "Réglages", icon: "settings" } as NavItem] : []),
  ];

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden bg-brand text-white md:block md:w-[244px] md:shrink-0">
        <div className="sticky top-0 flex h-screen flex-col p-4">
        <Link href="/" className="display mb-7 flex items-center gap-2 px-3 pt-3 text-[26px]">
          <span className="text-accent transition-transform duration-500 hover:rotate-[72deg]" aria-hidden="true">
            ★
          </span>
          BMS Team
        </Link>
        <NavLinks items={items} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/equipe-bms.webp" alt="" className="mt-auto mb-4 aspect-[4/3] w-full -rotate-2 rounded-2xl object-cover object-center opacity-90 transition-transform duration-500 hover:rotate-0" />
        {imported && <p className="mb-3 px-2 text-[11px] leading-snug text-white/55">Données Factorial du {formatStamp(imported.at)}</p>}
        <div className="flex items-center gap-3 px-2">
          <Avatar name={user.name} />
          <div className="min-w-0 text-[13px] leading-tight">
            <div className="truncate font-semibold">{user.name}</div>
            <SignOutButton />
          </div>
        </div>
        </div>
      </aside>
      <header className="flex items-center justify-between bg-brand px-4 py-3 text-white md:hidden">
        <Link href="/" className="display flex items-center gap-2 text-xl">
          <span className="text-accent" aria-hidden="true">
            ★
          </span>
          BMS Team
        </Link>
        <SignOutButton />
      </header>
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 md:px-10 md:py-10">
        <div className="mx-auto max-w-[1180px]">
          {hr && !live && (
            <p className="rise mb-6 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900" role="status">
              <b>Mode essai : aucun e-mail ne part.</b> Les messages sont seulement enregistrés dans <Link href="/rh?vue=messages" className="font-semibold underline">Vue RH › Messages</Link>.
            </p>
          )}
          {children}
        </div>
      </main>
      <BottomNav items={items} />
      <Toaster />
    </div>
  );
}
