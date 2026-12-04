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
    <main className="grid min-h-screen bg-white lg:grid-cols-[1.9fr_1fr]">
      <div className="relative flex min-h-[220px] flex-col justify-end overflow-hidden bg-[#2a1238] p-6 lg:min-h-screen lg:p-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/equipe-bms.webp" alt="L'équipe BMS International, bras levés sur les marches" className="absolute inset-0 size-full object-cover object-center" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgb(42 18 56 / 15%) 0%, rgb(42 18 56 / 35%) 45%, rgb(30 12 42 / 92%) 100%)" }} />
        <div className="rise relative max-w-lg">
          <p className="display text-[26px] leading-[1.1] text-white lg:text-[44px]">
            Tes congés, ton équipe, tes documents. <span className="text-accent">Au même endroit.</span>
          </p>
          <p className="mt-3 hidden text-[15px] text-white/75 lg:block">L'outil de l'équipe BMS International : poser un congé, voir qui est là, retrouver son contrat.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6 py-10 lg:p-12">
      <div className="rise w-full max-w-sm" style={{ "--i": 2 } as React.CSSProperties}>
        <div className="mb-6 flex size-12 -rotate-6 items-center justify-center rounded-2xl bg-brand text-2xl leading-none text-accent shadow-[inset_0_1px_0_rgb(255_255_255_/_18%)]" aria-hidden="true">
          ★
        </div>
        <h1 className="display text-[34px] leading-tight text-ink">BMS Team</h1>
        <p className="mt-1.5 mb-7 text-[15px] text-muted">Connecte-toi avec ton compte Google BMS.</p>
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
        {googleEnabled && <p className="mt-5 text-[13px] leading-relaxed text-muted">Utilise ton adresse <b className="font-semibold text-ink">@bms-inter.com</b>. Un souci pour entrer ? Écris à la RH.</p>}
      </div>
      </div>
    </main>
  );
}
