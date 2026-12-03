import { PhotoForm } from "@/components/PhotoForm";
import { photoOf } from "@/lib/photos";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addAdjustment, cancelEndContract, saveEmployee, uploadDocument } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { EndContract } from "@/components/EndContract";
import { DocumentList } from "@/components/DocumentList";
import { RequestDialog } from "@/components/RequestDialog";
import { RequestRow } from "@/components/RequestRow";
import { Avatar, fr } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { summaryFor } from "@/lib/balances";
import { unseal } from "@/lib/crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/email";
import { dayMarks, dialogData } from "@/lib/queries";
import { formatDate, today as currentDay, ymd } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const photo = await photoOf();
  const actor = await requireUser(["ADMIN", "RH"]);
  const { id } = await params;
  const person = await db.user.findUnique({
    where: { id },
    include: { team: true, manager: { select: { name: true } } },
  });
  if (!person) notFound();
  const reportCount = await db.user.count({ where: { managerId: id, active: true } });
  // Ouvrir la fiche d'un salarié laisse une trace : qui a regardé quoi.
  if (person.id !== actor.id) await audit(actor.email, "Fiche salarié consultée", person.email);
  const now = currentDay();
  const year = now.getUTCFullYear();
  const ctx = await loadContext();
  const [summary, requests, credits, documents, people, teams, dialog] = await Promise.all([
    summaryFor(person, year, ctx.rules),
    db.leaveRequest.findMany({
      where: { userId: id },
      include: {
        type: true,
        approver: { select: { name: true } },
        documents: { select: { id: true } },
      },
      orderBy: { startDate: "desc" },
      take: 40,
    }),
    db.credit.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.document.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        title: true,
        filename: true,
        size: true,
        createdAt: true,
        published: true,
      },
    }),
    db.user.findMany({
      where: { active: true, id: { not: id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.team.findMany({ orderBy: { name: "asc" } }),
    dialogData(id),
  ]);
  const taken = Object.fromEntries(Object.entries(dayMarks(requests.filter((r) => r.status === "APPROUVEE" || r.status === "EN_ATTENTE"))).map(([k, v]) => [k, v.color]));
  const date = (d: Date | null) => (d ? ymd(d) : "");
  const tiles: { label: string; value: string; hint?: string }[] = summary.unlimited
    ? [{ label: "Congés", value: "Illimité" }]
    : [
        {
          label: `Congés disponibles ${year}`,
          value: `${fr(summary.leave.available)} j`,
          hint: `droit ${fr(summary.leave.entitlement)} · report ${fr(summary.leave.carried)} · pris ${fr(summary.leave.taken)}`,
        },
        {
          label: "Télétravail restant",
          value: `${fr(summary.remote.left)} j`,
          hint: `sur ${fr(summary.remote.quota)}`,
        },
        {
          label: "Maladie en banque",
          value: `${fr(summary.sick.left)} j`,
          hint: `acquis ${fr(summary.sick.accrued)} · pris ${fr(summary.sick.taken)} · RH seulement`,
        },
      ];

  return (
    <>
      <Link href="/rh?vue=salaries" className="link rise mb-4 inline-block text-sm">
        ‹ Tous les salariés
      </Link>
      <div className="rise mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={person.name} size={64} photo={photo(person.id)} />
          <div>
            <h1 className="h1">{person.name}</h1>
            <p className="mt-1.5 text-[15px] text-muted">{[person.jobTitle, person.team?.name, person.manager ? `manager : ${person.manager.name}` : "sans manager"].filter(Boolean).join(" · ")}</p>
            <div className="mt-1.5">
              <PhotoForm userId={person.id} hasPhoto={Boolean(photo(person.id))} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/rh/salaries/${person.id}/espace`} className="btn-secondary">
            Voir son espace
          </Link>
          {person.id !== actor.id && (person.role !== "ADMIN" || actor.role === "ADMIN") && <EndContract id={person.id} name={person.name} reports={reportCount} people={people} managerId={person.managerId} endDate={person.endDate ? ymd(person.endDate) : ""} />}
          <RequestDialog types={dialog.types} people={[]} holidays={ctx.holidayNames} lastWednesdayOff={ctx.rules.lastWednesdayOff} today={ymd(now)} managerName={null} taken={taken} forUser={{ id: person.id, name: person.name }} label="Poser une absence pour lui ou elle" />
        </div>
      </div>

      {person.endDate && (
        <div className="rise mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            <b>{person.endDate < now ? "Contrat terminé" : "Fin de contrat prévue"} le {formatDate(person.endDate)}</b>
            {person.endReason ? ` · ${person.endReason}` : ""}
            {person.endNote ? ` · ${person.endNote}` : ""}
            {person.endDate < now ? ". Son accès est fermé." : ". Son accès se fermera le lendemain."}
          </span>
          {(person.role !== "ADMIN" || actor.role === "ADMIN") && <ActionButton action={cancelEndContract.bind(null, person.id)} label="Annuler la fin de contrat" confirm="Annuler la fin de contrat ? La date de sortie sera effacée." />}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {tiles.map((t, i) => (
          <div key={t.label} className="card lift rise p-5" style={{ "--i": i + 1 } as React.CSSProperties}>
            <div className="text-[13px] text-muted">{t.label}</div>
            <div className="display mt-1 text-[34px] leading-none text-brand">{t.value}</div>
            {t.hint && <div className="mt-1.5 text-[12px] text-muted">{t.hint}</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card rise p-5 md:p-6" style={{ "--i": 4 } as React.CSSProperties}>
          <h2 className="h2 mb-4">Fiche</h2>
          <ActionForm action={saveEmployee} submit="Enregistrer" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={person.id} />
            <div>
              <label className="label">Prénom et nom</label>
              <input name="name" defaultValue={person.name} className="input" required />
            </div>
            <div>
              <label className="label">E-mail BMS</label>
              <input name="email" type="email" defaultValue={person.email} className="input" required />
            </div>
            <div>
              <label className="label">Poste</label>
              <input name="jobTitle" defaultValue={person.jobTitle} className="input" />
            </div>
            <div>
              <label className="label">Équipe</label>
              <input name="team" defaultValue={person.team?.name ?? ""} className="input" list="teams" />
              <datalist id="teams">
                {teams.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">Manager (valide ses congés)</label>
              <select name="managerId" defaultValue={person.managerId ?? ""} className="input">
                <option value="">Aucun : validation automatique</option>
                {people.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
                {/* Un manager parti reste proposé : sinon, enregistrer la fiche effacerait le manager sans le dire. */}
                {person.manager && !people.some((m) => m.id === person.managerId) && <option value={person.managerId ?? ""}>{person.manager.name} (compte désactivé)</option>}
              </select>
            </div>
            <div>
              <label className="label">Règles de congés</label>
              <select name="policy" defaultValue={person.policy} className="input">
                <option value="STANDARD">Salarié ({fr(ctx.rules.annualDays)} jours)</option>
                <option value="STAGIAIRE">Stagiaire ({fr(ctx.rules.internDaysPerMonth)} jour par mois)</option>
                <option value="DIRECTION">Direction (illimité, sans validation)</option>
              </select>
            </div>
            <div>
              <label className="label">Date d'entrée</label>
              <input name="startDate" type="date" defaultValue={date(person.startDate)} className="input" />
            </div>
            <div>
              <label className="label">Date de sortie (fin de contrat)</label>
              <input name="endDate" type="date" defaultValue={date(person.endDate)} className="input" />
            </div>
            {actor.role === "ADMIN" && (
              <div>
                <label className="label">Droits dans l'outil</label>
                <select name="role" defaultValue={person.role} className="input">
                  <option value="SALARIE">Salarié</option>
                  <option value="RH">RH : voit tous les salariés</option>
                  <option value="ADMIN">Administrateur : RH + réglages</option>
                </select>
              </div>
            )}
            <div className="space-y-2 pt-1 sm:col-span-2">
              {actor.role === "ADMIN" && (
                <label className="flex items-start gap-2 text-sm">
                  <input type="hidden" name="financeField" value="1" />
                  <input type="checkbox" name="finance" defaultChecked={person.finance} className="mt-0.5 size-4 accent-brand" />
                  <span>
                    <b>Accès Finance</b> (CFO) : voit toutes les notes de frais, télécharge les justificatifs et marque les remboursements.
                  </span>
                </label>
              )}
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="wraCovered" defaultChecked={person.wraCovered} className="mt-0.5 size-4 accent-brand" />
                <span>
                  <b>Couvert par le Workers' Rights Act</b> (salaire de base jusqu'à 600 000 Rs par an) : ses congés non pris au-delà du report sont à payer, pas perdus.
                </span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="hidden" name="active" value="off" />
                <input type="checkbox" name="active" value="on" defaultChecked={person.active} className="size-4 accent-brand" />
                <b>Compte actif</b> (peut se connecter)
              </label>
            </div>
            <div className="sm:col-span-2">
              {person.endDate && (
                <p className="mb-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
                  Sortie le {formatDate(person.endDate)} : les droits à congés et à télétravail de l'année sont déjà au prorata. Jours restants à payer à la sortie : {fr(Math.max(0, summary.leave.available))} j.
                </p>
              )}
            </div>
          </ActionForm>
        </section>

        <div className="space-y-6">
          <section className="card rise p-5 md:p-6" style={{ "--i": 5 } as React.CSSProperties}>
            <h2 className="h2 mb-1">Contrat et documents</h2>
            <p className="text-[13px] text-muted">Chiffrés en base. Visibles par ce salarié et par la RH, jamais par son manager.</p>
            <DocumentList documents={documents} canDelete />
            <ActionForm action={uploadDocument} submit="Déposer" reset className="mt-3 grid gap-2 border-t border-line pt-4 sm:grid-cols-[130px_1fr]" buttonClass="btn-primary sm:col-span-2 sm:justify-self-end">
              <input type="hidden" name="userId" value={person.id} />
              <select name="kind" className="input" aria-label="Type de document">
                <option value="CONTRAT">Contrat</option>
                <option value="AVENANT">Avenant</option>
                <option value="AUTRE">Autre</option>
              </select>
              <input name="title" className="input" placeholder="Titre (ex. Contrat signé 2026)" />
              <input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.docx" className="input text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-soft file:px-3 file:py-1 file:text-[13px] file:font-semibold sm:col-span-2" />
            </ActionForm>
          </section>

          <section className="card rise p-5 md:p-6" style={{ "--i": 6 } as React.CSSProperties}>
            <h2 className="h2 mb-2">Ajuster un compteur</h2>
            <ActionForm action={addAdjustment} submit="Ajouter" reset className="grid gap-2 sm:grid-cols-4" buttonClass="btn-primary sm:col-span-4 sm:justify-self-end">
              <input type="hidden" name="userId" value={person.id} />
              <select name="counter" className="input sm:col-span-2" aria-label="Compteur">
                <option value="CONGES">Congés</option>
                <option value="MALADIE">Banque maladie</option>
              </select>
              <input name="year" type="number" defaultValue={year} className="input" aria-label="Année" />
              <input name="days" className="input" placeholder="+1 ou -0,5" aria-label="Jours" required />
              <select name="kind" className="input sm:col-span-2" aria-label="Nature">
                <option value="AJUSTEMENT">Ajustement</option>
                <option value="REPORT">Report de l'année précédente (remplace le calcul)</option>
              </select>
              <input name="reason" className="input sm:col-span-2" placeholder="Motif (le salarié le verra)" required />
            </ActionForm>
            {credits.length > 0 && (
              <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
                {credits.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">
                      {c.year} · {c.counter === "MALADIE" ? "Maladie" : c.kind === "REPORT" ? "Report" : c.kind === "FERIE_TRAVAILLE" ? "Férié travaillé" : "Ajustement"} · <span className="text-muted">{c.reason}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {c.status === "EN_ATTENTE" && <span className="badge-amber">En attente</span>}
                      <b>
                        {Number(c.days) > 0 ? "+" : ""}
                        {fr(Number(c.days))} j
                      </b>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="card rise mt-6 p-5 md:p-6" style={{ "--i": 7 } as React.CSSProperties}>
        <h2 className="h2 mb-1">Coordonnées</h2>
        <p className="mb-3 text-[13px] text-muted">Remplies par le salarié dans son profil. Visibles par la RH seulement.</p>
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Téléphone", unseal(person.phone)],
            ["Date de naissance", person.birthDate ? formatDate(person.birthDate) : ""],
            ["Adresse", unseal(person.address)],
            ["En cas d'urgence", [unseal(person.emergencyName), unseal(person.emergencyPhone)].filter(Boolean).join(" · ")],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] text-muted">{label}</dt>
              <dd className="font-semibold">{value || <span className="font-normal text-muted">Non renseigné</span>}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card rise mt-6 p-5 md:p-6" style={{ "--i": 8 } as React.CSSProperties}>
        <h2 className="h2 mb-1">Absences</h2>
        {requests.length === 0 ? (
          <p className="py-4 text-sm text-muted">Aucune absence enregistrée.</p>
        ) : (
          <ul className="divide-y divide-line">
            {requests.map((r, i) => (
              <RequestRow key={r.id} request={r} canCancel={r.status === "APPROUVEE" || r.status === "EN_ATTENTE"} index={Math.min(i, 10)} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
