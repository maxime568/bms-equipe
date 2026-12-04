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
import { formatAmount, isFinance } from "@/lib/expenses";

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
  // Vue d'ensemble : l'essentiel d'un coup d'œil, avant le détail.
  const finance = isFinance(actor);
  const expenses = finance ? await db.expense.groupBy({ by: ["status", "currency"], where: { userId: id }, _sum: { amount: true }, _count: true }) : [];
  const ahead = requests.filter((r) => (r.status === "APPROUVEE" || r.status === "EN_ATTENTE") && r.endDate >= now).sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  const months = person.startDate && person.startDate <= now ? (now.getUTCFullYear() - person.startDate.getUTCFullYear()) * 12 + now.getUTCMonth() - person.startDate.getUTCMonth() - (now.getUTCDate() < person.startDate.getUTCDate() ? 1 : 0) : -1;
  const seniority = months < 0 ? "" : months < 1 ? "moins d'un mois" : [Math.floor(months / 12) ? `${Math.floor(months / 12)} an${months >= 24 ? "s" : ""}` : "", months % 12 ? `${months % 12} mois` : ""].filter(Boolean).join(" et ");
  const state = person.endDate && person.endDate < now ? { label: "Contrat terminé", cls: "bg-zinc-100 text-zinc-700" } : !person.active ? { label: "Compte désactivé", cls: "bg-zinc-100 text-zinc-700" } : person.startDate && person.startDate > now ? { label: `Arrive le ${formatDate(person.startDate)}`, cls: "bg-sky-50 text-sky-800" } : person.endDate ? { label: `En poste jusqu'au ${formatDate(person.endDate)}`, cls: "bg-amber-50 text-amber-900" } : { label: "En poste", cls: "bg-emerald-50 text-emerald-800" };
  const EXPENSE_LABEL: Record<string, string> = { EN_ATTENTE: "En attente", VALIDEE: "Validées, à rembourser", REMBOURSEE: "Remboursées", REFUSEE: "Refusées", ANNULEE: "Annulées" };
  const docCount = (kinds: string[]) => documents.filter((d) => kinds.includes(d.kind)).length;
  const tile = (d: Date) => (
    <span className="w-11 shrink-0 rounded-lg border border-line bg-white py-1 text-center leading-none">
      <span className="block text-[9px] font-bold text-hibiscus uppercase">{d.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span>
      <span className="text-[15px] font-bold">{d.getUTCDate()}</span>
    </span>
  );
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

      <div className="rise mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13.5px]">
        <span className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${state.cls}`}>● {state.label}</span>
        <span><span className="text-muted">E-mail</span> <b className="font-semibold">{person.email}</b></span>
        {person.startDate && <span><span className="text-muted">Date de début</span> <b className="font-semibold">{formatDate(person.startDate)}</b>{seniority && <span className="text-muted"> (il y a {seniority})</span>}</span>}
        {reportCount > 0 && <span><span className="text-muted">Manage</span> <b className="font-semibold">{reportCount} personne{reportCount > 1 ? "s" : ""}</b></span>}
      </div>

      <div className={`mb-6 grid gap-4 md:grid-cols-2 ${finance ? "xl:grid-cols-3" : ""}`}>
        <section className="card rise p-5" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[14px] font-bold">Congés et absences à venir</h2>
            <Link href={`/rh/salaries/${person.id}/espace`} className="text-[12.5px] font-semibold text-brand hover:underline">Son agenda ›</Link>
          </div>
          {ahead.length === 0 ? (
            <p className="py-3 text-[13px] text-muted">Rien de posé pour la suite.</p>
          ) : (
            <ul className="space-y-2">
              {ahead.slice(0, 4).map((r) => (
                <li key={r.id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${r.status === "EN_ATTENTE" ? "bg-amber-50" : "bg-page"}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold">{r.type.name}</div>
                    <div className="text-[12px] text-muted">{fr(Number(r.days))} jour{Number(r.days) > 1 ? "s" : ""} · {r.status === "EN_ATTENTE" ? "en attente de validation" : "validé"}</div>
                  </div>
                  {tile(r.startDate)}
                  {ymd(r.endDate) !== ymd(r.startDate) && <><span className="text-muted">›</span>{tile(r.endDate)}</>}
                </li>
              ))}
              {ahead.length > 4 && <li className="text-[12.5px] text-muted">et {ahead.length - 4} autre{ahead.length > 5 ? "s" : ""}, voir « Absences » plus bas.</li>}
            </ul>
          )}
        </section>
        {finance && (
          <section className="card rise p-5" style={{ "--i": 2 } as React.CSSProperties}>
            <h2 className="mb-3 text-[14px] font-bold">Notes de frais</h2>
            {expenses.length === 0 ? (
              <p className="py-3 text-[13px] text-muted">Aucune note de frais.</p>
            ) : (
              <ul className="divide-y divide-line text-[13.5px]">
                {["EN_ATTENTE", "VALIDEE", "REMBOURSEE", "REFUSEE"].flatMap((st) => expenses.filter((e) => e.status === st).map((e) => (
                  <li key={`${st}-${e.currency}`} className="flex items-center justify-between gap-3 py-2">
                    <span>{EXPENSE_LABEL[st]} <span className="text-muted">({e._count})</span></span>
                    <b className="font-semibold whitespace-nowrap">{formatAmount(e._sum.amount ?? 0, e.currency)}</b>
                  </li>
                )))}
              </ul>
            )}
          </section>
        )}
        <section className="card rise p-5" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[14px] font-bold">Documents</h2>
            <a href="#documents" className="text-[12.5px] font-semibold text-brand hover:underline">Voir ›</a>
          </div>
          <ul className="divide-y divide-line text-[13.5px]">
            {([["Contrats", ["CONTRAT"]], ["Avenants", ["AVENANT"]], ["Justificatifs", ["JUSTIFICATIF"]], ["Autres documents", ["AUTRE"]]] as [string, string[]][]).map(([label, kinds]) => (
              <li key={label} className="flex items-center justify-between py-2">
                <span>{label}</span>
                <b className={`font-semibold ${label === "Contrats" && docCount(kinds) === 0 ? "text-amber-700" : ""}`}>{label === "Contrats" && docCount(kinds) === 0 ? "aucun" : docCount(kinds)}</b>
              </li>
            ))}
          </ul>
          {documents.some((d) => !d.published) && <p className="mt-2 text-[12px] text-amber-800">{documents.filter((d) => !d.published).length} encore à vérifier avant d'être visible{documents.filter((d) => !d.published).length > 1 ? "s" : ""}.</p>}
        </section>
      </div>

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
          <section id="documents" className="card rise scroll-mt-6 p-5 md:p-6" style={{ "--i": 5 } as React.CSSProperties}>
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
            ["E-mail personnel", unseal(person.personalEmail)],
            ["Groupe sanguin", unseal(person.bloodGroup)],
            ["Deuxième contact d'urgence", unseal(person.emergencyOther)],
            ["Antécédents médicaux", unseal(person.medicalNotes)],
            ["Genre", unseal(person.gender)],
            ["Nationalité", unseal(person.nationality)],
            ["Numéro d'identité", unseal(person.idNumber)],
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
