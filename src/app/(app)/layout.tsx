import Link from "next/link";
import { BottomNav, NavLinks, type NavItem } from "@/components/NavLinks";
import { SignOutButton } from "@/components/SessionButtons";
import { Toaster } from "@/components/Toaster";
import { isHR, requireUser, teamOf } from "@/lib/auth";
import { db } from "@/lib/db";
import { mailLive } from "@/lib/email";
import { isFinance } from "@/lib/expenses";
import { photoOf } from "@/lib/photos";
import { formatStamp, lastImport } from "@/lib/factorial";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const hr = isHR(user);
  const team = await teamOf(user.id);
  const scope = hr ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] };
  const finance = isFinance(user);
  const [pendingExpenses, toReimburse] = await Promise.all([
    // Notes de frais à valider : par le manager (ou un manager au-dessus), ou par un administrateur en secours.
    db.expense.count({
      where: {
        status: "EN_ATTENTE",
        userId: { not: user.id },
        ...(user.role === "ADMIN" ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] }),
      },
    }),
    finance ? db.expense.count({ where: { status: "VALIDEE" } }) : 0,
  ]);
  const [pendingRequests, pendingCredits, live] = await Promise.all([
    db.leaveRequest.count({
      where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope },
    }),
    db.credit.count({
      where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope },
    }),
    hr ? mailLive() : true,
  ]);
  const imported = await lastImport();
  const myPhoto = (await photoOf())(user.id);
  const toValidate = pendingRequests + pendingCredits + pendingExpenses;
  const validates = hr || team.length > 0 || toValidate > 0;

  const items: NavItem[] = [
    {
      href: "/",
      label: "Accueil",
      short: "Accueil",
      icon: "home",
      section: "Moi",
    },
    {
      href: "/conges",
      label: "Congés et absences",
      short: "Congés",
      icon: "calendar",
      section: "Moi",
    },
    ...(validates
      ? [
          {
            href: "/validations",
            label: "À valider",
            short: "Valider",
            icon: "check",
            count: toValidate,
            section: "Moi",
          } as NavItem,
        ]
      : []),
    {
      href: "/frais",
      label: "Notes de frais",
      short: "Frais",
      icon: "receipt",
      count: toReimburse,
      section: "Moi",
    },
    {
      href: "/profil",
      label: "Mon profil",
      short: "Profil",
      icon: "user",
      section: "Moi",
    },
    {
      href: "/calendrier",
      label: "Calendrier d'équipe",
      short: "Équipe",
      icon: "calendar",
      section: "Équipe",
    },
    {
      href: "/organigramme",
      label: "Organigramme",
      short: "Orga",
      icon: "org",
      section: "Équipe",
    },
    {
      href: "/vie-equipe",
      label: "Vie d'équipe",
      short: "Bravos",
      icon: "heart",
      section: "Équipe",
    },
    ...(hr
      ? [
          {
            href: "/rh",
            label: "Vue RH",
            short: "RH",
            icon: "chart",
            section: "Gestion",
          } as NavItem,
        ]
      : []),
    ...(user.role === "ADMIN"
      ? [
          {
            href: "/parametres",
            label: "Réglages",
            icon: "settings",
            section: "Gestion",
          } as NavItem,
        ]
      : []),
  ];

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden bg-brand-dark text-white md:block md:w-[236px] md:shrink-0">
        <div className="sticky top-0 flex h-screen flex-col px-3 py-4">
          <Link href="/" className="flex items-center gap-2.5 px-2.5 pt-1 pb-1">
            <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-[15px] leading-none text-accent shadow-[inset_0_1px_0_rgb(255_255_255_/_18%)]" aria-hidden="true">
              ★
            </span>
            <span className="text-[15px] font-semibold tracking-tight">BMS Team</span>
          </Link>
          <NavLinks items={items} />
          <div className="mt-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/equipe-bms.webp" alt="" className="mb-3 aspect-[16/9] w-full rounded-xl object-cover object-center opacity-80 ring-1 ring-white/10" />
            {imported && <p className="mb-3 px-2.5 text-[11px] leading-snug text-white/40">Données Factorial du {formatStamp(imported.at)}</p>}
            <div className="flex items-center gap-2.5 border-t border-white/10 px-2.5 pt-3">
              {myPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={myPhoto} alt="" width={32} height={32} className="size-8 shrink-0 rounded-full object-cover object-top ring-1 ring-white/20" />
              ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-semibold text-white">
                {user.name
                  .split(/\s+/)
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </span>
              )}
              <div className="min-w-0 text-[13px] leading-tight">
                <div className="truncate font-medium">{user.name}</div>
                <SignOutButton />
              </div>
            </div>
          </div>
        </div>
      </aside>
      <header className="flex items-center justify-between bg-brand-dark px-4 py-3 text-white md:hidden">
        <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-[15px] leading-none text-accent" aria-hidden="true">
            ★
          </span>
          BMS Team
        </Link>
        <SignOutButton />
      </header>
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 md:px-10 md:py-9">
        <div className="mx-auto max-w-[1480px]">
          {hr && !live && (
            <p className="rise mb-6 flex items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] text-muted" role="status">
              <span className="size-1.5 shrink-0 rounded-full bg-lagoon" />
              <span>
                <b className="font-semibold text-ink">Mode essai : aucun e-mail ne part.</b> Les messages sont seulement enregistrés dans{" "}
                <Link href="/rh?vue=messages" className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
                  Vue RH › Messages
                </Link>
                .
              </span>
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
