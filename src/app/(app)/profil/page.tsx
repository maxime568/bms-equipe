import { saveProfile } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocumentList } from "@/components/DocumentList";
import { Gauge } from "@/components/Gauge";
import { Avatar } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { unseal } from "@/lib/crypto";
import { db } from "@/lib/db";
import { profileCompletion } from "@/lib/profile";
import { formatDate, fullMonths, today as currentDay, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

export default async function ProfilePage() {
  const user = await requireUser();
  const now = currentDay();
  const [manager, team, documents, ctx, reports] = await Promise.all([
    user.managerId
      ? db.user.findUnique({
          where: { id: user.managerId },
          select: { name: true, jobTitle: true },
        })
      : null,
    user.teamId ? db.team.findUnique({ where: { id: user.teamId } }) : null,
    db.document.findMany({
      where: { userId: user.id, published: true },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        title: true,
        filename: true,
        size: true,
        createdAt: true,
      },
    }),
    loadContext(),
    db.user.count({ where: { managerId: user.id, active: true } }),
  ]);
  const months = user.startDate ? fullMonths(user.startDate, now) : 0;
  const seniority = months >= 12 ? `${Math.floor(months / 12)} an${months >= 24 ? "s" : ""}${months % 12 ? ` et ${months % 12} mois` : ""}` : `${months} mois`;
  const completion = profileCompletion(user);
  const policy = user.policy === "DIRECTION" ? "Direction : congés et télétravail illimités" : user.policy === "STAGIAIRE" ? `Stagiaire : ${ctx.rules.internDaysPerMonth} jour de congé par mois` : `${ctx.rules.annualDays} jours de congé et ${ctx.rules.remoteDays} jours de télétravail par an`;
  const facts = [
    { label: "Poste", value: user.jobTitle || "À compléter par la RH" },
    { label: "Équipe", value: team?.name ?? "—" },
    {
      label: "Date d'entrée",
      value: user.startDate ? `${formatDate(user.startDate)} · ${seniority} chez BMS` : "À compléter par la RH",
    },
    ...(user.endDate ? [{ label: "Fin de contrat", value: formatDate(user.endDate) }] : []),
    { label: "Mes droits", value: policy },
    ...(reports
      ? [
          {
            label: "Mon équipe",
            value: `${reports} personne${reports > 1 ? "s" : ""} en direct`,
          },
        ]
      : []),
  ];
  const contracts = documents.filter((d) => d.kind !== "JUSTIFICATIF");
  const proofs = documents.filter((d) => d.kind === "JUSTIFICATIF");

  return (
    <>
      <section className="hero rise relative mb-6 overflow-hidden rounded-[32px] px-6 py-8 text-white md:px-10">
        <span className="blob -top-10 right-16 size-56 bg-hibiscus" />
        <span className="blob -bottom-16 left-1/2 size-64 bg-lagoon" style={{ animationDelay: "-8s", opacity: 0.35 }} />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="rounded-full ring-4 ring-white/25">
            <Avatar name={user.name} size={84} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[40px] leading-none text-white md:text-[52px]">{user.name}</h1>
            <p className="mt-2 text-white/80">
              {[user.jobTitle, team?.name].filter(Boolean).join(" · ")} · {user.email}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-3xl bg-white/10 px-4 py-3 backdrop-blur">
            <Gauge value={completion} total={100} color="#ff9838" size={64}>
              <span className="text-[13px] font-bold">{completion}%</span>
            </Gauge>
            <div className="text-[13px] leading-tight">
              <b>{completion === 100 ? "Profil complet" : "Profil à compléter"}</b>
              <span className="block text-white/70">{completion === 100 ? "Merci !" : "Quelques champs ci-dessous"}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="card rise p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
            <h2 className="h2 mb-3">Mon poste</h2>
            <dl className="divide-y divide-line text-[15px]">
              {facts.map((f) => (
                <div key={f.label} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 py-2.5">
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="text-right font-semibold">{f.value}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-6 py-2.5">
                <dt className="text-muted">Mon manager</dt>
                <dd className="flex items-center gap-2 font-semibold">
                  {manager ? (
                    <>
                      <Avatar name={manager.name} size={28} />
                      {manager.name}
                    </>
                  ) : (
                    "Aucun"
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[13px] text-muted">Une erreur ? Ces informations sont tenues par la RH : écris-lui.</p>
          </section>

          <section className="card rise p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
            <h2 className="h2 mb-1">Mon contrat et mes avenants</h2>
            <p className="text-[13px] text-muted">Déposés par la RH. Toi seul·e et la RH pouvez les ouvrir.</p>
            <DocumentList documents={contracts} />
          </section>

          <section className="card rise p-5 md:p-6" style={{ "--i": 3 } as React.CSSProperties}>
            <h2 className="h2 mb-1">Mes justificatifs</h2>
            <p className="text-[13px] text-muted">Certificats joints à tes absences. Ton manager ne les voit pas.</p>
            <DocumentList documents={proofs} />
          </section>
        </div>

        <section className="card rise h-fit p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Mes coordonnées</h2>
          <p className="mb-4 text-[13px] text-muted">Tu les remplis toi-même. Seule la RH peut les voir.</p>
          <ActionForm action={saveProfile} submit="Enregistrer mon profil" className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="phone">
                Téléphone
              </label>
              <input id="phone" name="phone" type="tel" defaultValue={unseal(user.phone)} className="input" placeholder="+230 5…" autoComplete="tel" />
            </div>
            <div>
              <label className="label" htmlFor="birthDate">
                Date de naissance
              </label>
              <input id="birthDate" name="birthDate" type="date" defaultValue={user.birthDate ? ymd(user.birthDate) : ""} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="address">
                Adresse
              </label>
              <input id="address" name="address" defaultValue={unseal(user.address)} className="input" autoComplete="street-address" />
            </div>
            <label className="flex items-start gap-2 rounded-2xl bg-brand-soft p-3.5 text-sm sm:col-span-2">
              <input type="checkbox" name="showBirthday" defaultChecked={user.showBirthday} className="mt-0.5 size-4 accent-brand" />
              <span>
                <b>Afficher ma date d'anniversaire à mes collègues.</b> Seulement le jour et le mois, jamais l'année. Elle apparaît sur leur page d'accueil la semaine qui précède.
              </span>
            </label>
            <div className="border-t border-line pt-4 sm:col-span-2">
              <h3 className="text-[15px] font-bold">Personne à prévenir en cas d'urgence</h3>
            </div>
            <div>
              <label className="label" htmlFor="emergencyName">
                Nom et lien (ex. Marie, ma sœur)
              </label>
              <input id="emergencyName" name="emergencyName" defaultValue={unseal(user.emergencyName)} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="emergencyPhone">
                Son téléphone
              </label>
              <input id="emergencyPhone" name="emergencyPhone" type="tel" defaultValue={unseal(user.emergencyPhone)} className="input" />
            </div>
            <div className="sm:col-span-2" />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
