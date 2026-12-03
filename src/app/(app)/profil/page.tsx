import { PhotoForm } from "@/components/PhotoForm";
import { photoOf } from "@/lib/photos";
import { saveProfile } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocumentList } from "@/components/DocumentList";
import { Avatar, BannerArt } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { unseal } from "@/lib/crypto";
import { db } from "@/lib/db";
import { profileCompletion } from "@/lib/profile";
import { formatDate, fullMonths, today as currentDay, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

export default async function ProfilePage() {
  const photo = await photoOf();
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
      <section className="banner rise mb-6 px-6 py-7 md:px-9 md:py-8">
        <BannerArt />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="rounded-full bg-white ring-2 ring-white/40">
            <Avatar name={user.name} size={76} photo={photo(user.id)} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="h1 !text-white">{user.name}</h1>
            <p className="mt-1.5 text-sm text-white/75">
              {[user.jobTitle, team?.name].filter(Boolean).join(" · ")} · {user.email}
            </p>
            <div className="mt-3 flex max-w-xs items-center gap-3 text-[12.5px] text-white/80">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-accent" style={{ width: `${completion}%` }} />
              </div>
              {completion === 100 ? "Profil complet" : `Profil complété à ${completion} %`}
            </div>
          </div>
        </div>
      </section>
      <div className="-mt-3 mb-5">
        <PhotoForm userId={user.id} hasPhoto={Boolean(photo(user.id))} />
      </div>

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
                      <Avatar name={manager.name} size={28} photo={user.managerId ? photo(user.managerId) : null} />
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
              <input type="checkbox" name="hideBirthday" defaultChecked={!user.showBirthday} className="mt-0.5 size-4 accent-brand" />
              <span>
                <b>Masquer mon anniversaire à mes collègues.</b> Par défaut, ils voient le jour et le mois sur leur page d'accueil la semaine qui précède. Personne ne voit jamais l'année, donc pas ton âge.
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
            <div className="border-t border-line pt-4 sm:col-span-2">
              <h3 className="text-[15px] font-bold">Pour faire connaissance</h3>
              <p className="text-[13px] text-muted">Facultatif. Tes collègues le voient dans « Vie d'équipe », quand tu es le portrait de la semaine.</p>
            </div>
            <div>
              <label className="label" htmlFor="funFood">
                Mon plat préféré
              </label>
              <input id="funFood" name="funFood" defaultValue={user.funFood} maxLength={80} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="funTalent">
                Mon talent caché
              </label>
              <input id="funTalent" name="funTalent" defaultValue={user.funTalent} maxLength={80} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="funPlace">
                Ma destination de rêve
              </label>
              <input id="funPlace" name="funPlace" defaultValue={user.funPlace} maxLength={80} className="input" />
            </div>
            <div className="sm:col-span-2" />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
