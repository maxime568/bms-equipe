import Link from "next/link";
import { PhotoForm } from "@/components/PhotoForm";
import { photoOf } from "@/lib/photos";
import { saveProfile } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocumentList } from "@/components/DocumentList";
import { Avatar, BannerArt } from "@/components/ui";
import { isHR, requireUser } from "@/lib/auth";
import { FUN_FACTS } from "@/lib/fun";
import { unseal } from "@/lib/crypto";
import { db } from "@/lib/db";
import { BLOOD_GROUPS, GENDERS, profileCompletion, profileMissing } from "@/lib/profile";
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
            {completion < 100 && <p className="mt-1.5 text-[12.5px] text-white/70">Il manque : {profileMissing(user).join(", ")}.</p>}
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
            {isHR(user) ? (
              <Link href={`/rh/salaries/${user.id}`} className="mt-3 inline-block text-[13px] font-semibold text-brand hover:underline">
                Modifier mon poste, mon équipe ou mon manager
              </Link>
            ) : (
              <p className="mt-3 text-[13px] text-muted">Une erreur ? Ces informations sont tenues par la RH : écris-lui.</p>
            )}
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
            <div>
              <label className="label" htmlFor="gender">
                Genre <span className="font-normal text-muted">(facultatif)</span>
              </label>
              <select id="gender" name="gender" defaultValue={unseal(user.gender)} className="input">
                <option value="">Non renseigné</option>
                {GENDERS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="nationality">
                Nationalité
              </label>
              <input id="nationality" name="nationality" defaultValue={unseal(user.nationality)} className="input" placeholder="ex. Mauricienne" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="idNumber">
                Numéro de carte d'identité ou de passeport
              </label>
              <input id="idNumber" name="idNumber" defaultValue={unseal(user.idNumber)} className="input" autoComplete="off" />
            </div>
            <div>
              <label className="label" htmlFor="personalEmail">
                E-mail personnel
              </label>
              <input id="personalEmail" name="personalEmail" type="email" defaultValue={unseal(user.personalEmail)} className="input" placeholder="pour te joindre hors BMS" />
            </div>
            <div>
              <label className="label" htmlFor="bloodGroup">
                Groupe sanguin <span className="font-normal text-muted">(facultatif)</span>
              </label>
              <select id="bloodGroup" name="bloodGroup" defaultValue={unseal(user.bloodGroup)} className="input">
                <option value="">Je ne sais pas / je préfère ne pas le dire</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <p className="rounded-2xl bg-brand-soft p-3.5 text-[13px] sm:col-span-2">
              <b>Ta date de naissance est facultative.</b> Si tu la renseignes, tes collègues voient ton anniversaire (jour et mois) sur leur page d'accueil. Personne ne voit jamais l'année, donc pas ton âge.
            </p>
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
            <div className="sm:col-span-2">
              <label className="label" htmlFor="emergencyOther">
                Deuxième personne à prévenir <span className="font-normal text-muted">(nom, lien et téléphone)</span>
              </label>
              <input id="emergencyOther" name="emergencyOther" defaultValue={unseal(user.emergencyOther)} className="input" placeholder="ex. Paul, mon frère, 5 123 4567" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="medicalNotes">
                Antécédents médicaux éventuels <span className="font-normal text-muted">(allergies, traitement… ou « Aucun »)</span>
              </label>
              <input id="medicalNotes" name="medicalNotes" defaultValue={unseal(user.medicalNotes)} className="input" autoComplete="off" />
              <p className="mt-1 text-[12px] text-muted">Utile en cas d'urgence. Lu par la RH seulement, jamais par ton manager ni tes collègues.</p>
            </div>
            <div className="border-t border-line pt-4 sm:col-span-2">
              <h3 className="text-[15px] font-bold">Quelques faits insolites sur moi</h3>
              <p className="text-[13px] text-muted">Tout est facultatif. Tes collègues les découvrent dans « Vie d'équipe » et, de temps en temps, dans un « Le saviez-vous ? » sur leur page d'accueil.</p>
            </div>
            {FUN_FACTS.map((f) => (
              <div key={f.key} className={f.key === "funFact" || f.key === "funPlace" ? "sm:col-span-2" : ""}>
                <label className="label" htmlFor={f.key}>
                  {f.mine}
                </label>
                <input id={f.key} name={f.key} defaultValue={user[f.key]} maxLength={200} className="input" />
              </div>
            ))}
            <div className="sm:col-span-2" />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
