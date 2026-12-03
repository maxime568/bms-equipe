import { redirect } from "next/navigation";
import { DemoLogin, GoogleButton } from "@/components/SessionButtons";
import { demoPasswordRequired, devLoginEnabled, getCurrentUser, googleEnabled, hasRealUsers } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;
  const local = process.env.NODE_ENV !== "production";
  // En ligne : comptes fictifs seulement, et plus du tout dès que de vrais salariés sont en base.
  const demoOpen = devLoginEnabled && (local || !(await hasRealUsers()));
  const demoUsers = demoOpen
    ? await db.user.findMany({
        where: {
          active: true,
          ...(local ? {} : { email: { endsWith: "@demo.local" } }),
        },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        take: 200,
        select: { email: true, name: true, jobTitle: true },
      })
    : [];

  return (
    <main className="flex min-h-screen items-center justify-center gap-14 p-4">
      <div className="rise hidden max-w-md lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/equipe-bms.webp" alt="L'équipe BMS International, bras levés sur les marches" className="aspect-[4/3] w-full rounded-3xl object-cover object-center shadow-[0_24px_48px_-24px_rgb(27_21_36_/_35%)] ring-1 ring-line" />
        <p className="display mt-6 text-[26px] leading-tight text-ink">Tes congés, ton équipe, tes documents. Au même endroit.</p>
      </div>
      <div className="card rise w-full max-w-sm p-8" style={{ "--i": 2 } as React.CSSProperties}>
        <div className="mb-5 flex size-10 items-center justify-center rounded-xl bg-brand text-xl leading-none text-accent shadow-[inset_0_1px_0_rgb(255_255_255_/_18%)]" aria-hidden="true">
          ★
        </div>
        <h1 className="text-[26px] leading-tight text-ink">BMS Team</h1>
        <p className="mt-1 mb-6 text-sm text-muted">Connecte-toi avec ton compte BMS.</p>
        {error && <p className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Connexion refusée. L'outil n'est peut-être pas encore ouvert. Sinon, utilise ton adresse @bms-inter.com ou demande à la RH d'ajouter ton compte.</p>}
        {googleEnabled && <GoogleButton />}
        {demoOpen && (
          <div className={googleEnabled ? "mt-6 border-t border-line pt-5" : ""}>
            <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">{local ? "Connexion locale de développement" : "Mode démo · comptes fictifs"}</p>
            <div className="max-h-72 overflow-y-auto pr-1">
              <DemoLogin
                passwordRequired={demoPasswordRequired}
                users={demoUsers.map((u) => ({
                  email: u.email,
                  label: `${u.name} · ${u.jobTitle}`,
                }))}
              />
            </div>
          </div>
        )}
        {!googleEnabled && !demoOpen && <p className="text-sm text-muted">La connexion Google n'est pas encore configurée (voir le README).</p>}
      </div>
    </main>
  );
}
