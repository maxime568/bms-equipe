import { photoOf } from "@/lib/photos";
import { deleteHoliday, importFromFactorial, saveHoliday, saveLeaveType, saveSettings, setAccess, setAccessOpen, assignPhoto, discardPhoto, importSitePhotos } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { Avatar, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { smtpConfigured } from "@/lib/email";
import { formatStamp, lastImport } from "@/lib/factorial";
import { cleanTitle, formatDate, today as currentDay, utc } from "@/lib/rules";
import { getSettings } from "@/lib/settings";

const FIELDS: { key: "annualDays" | "carryOverMax" | "remoteDays" | "sickDays" | "sickCertificateAfter" | "internDaysPerMonth" | "firstYear"; label: string; hint: string }[] = [
  { key: "annualDays", label: "Jours de congé par an", hint: "Crédités le 1er janvier, au prorata l'année d'arrivée et de départ." },
  { key: "carryOverMax", label: "Report maximum", hint: "Jours non pris qui passent sur l'année suivante." },
  { key: "remoteDays", label: "Jours de télétravail par an", hint: "Au prorata aussi." },
  { key: "sickDays", label: "Jours de maladie par an", hint: "Après 12 mois. Les jours non pris se cumulent." },
  { key: "sickCertificateAfter", label: "Certificat médical au-delà de", hint: "Nombre de jours d'arrêt sans certificat." },
  { key: "internDaysPerMonth", label: "Stagiaires : jours par mois", hint: "" },
  { key: "firstYear", label: "Première année gérée", hint: "Ses reports viennent de la reprise Factorial." },
];

export default async function SettingsPage() {
  const photo = await photoOf();
  const me = await requireUser(["ADMIN"]);
  const now = currentDay();
  const imported = await lastImport();
  const nowLocal = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 16);
  const [settings, holidays, types, logs] = await Promise.all([
    getSettings(),
    db.holiday.findMany({ where: { date: { gte: utc(now.getUTCFullYear(), 0, 1) } }, orderBy: { date: "asc" } }),
    db.leaveType.findMany({ orderBy: { position: "asc" } }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 25 }),
  ]);
  const staff = await db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, jobTitle: true, role: true, finance: true } });
  const privileged = staff.filter((p) => p.role !== "SALARIE" || p.finance).sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "fr") : a.role === "ADMIN" ? -1 : b.role === "ADMIN" ? 1 : a.role === "RH" ? -1 : 1));
  const open = settings.accessOpen === "1";
  const [waitingPhotos, withPhoto] = await Promise.all([db.photo.findMany({ where: { userId: null }, orderBy: { label: "asc" }, select: { id: true, label: true } }), db.photo.count({ where: { userId: { not: null } } })]);
  const noPhoto = staff.filter((p) => !photo(p.id));
  const roleOptions = (
    <>
      <option value="SALARIE">Salarié</option>
      <option value="RH">RH</option>
      <option value="ADMIN">Administrateur</option>
    </>
  );
  return (
    <>
      <PageHeader title="Réglages" subtitle="Toutes les règles se changent ici, sans toucher au code." />
      <section className={`rise mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-5 md:p-6 ${open ? "border-line bg-white" : "border-[#f3d9a8] bg-[#fdf6e7]"}`}>
        <div className="max-w-2xl">
          <h2 className="h2 mb-1 flex items-center gap-2">
            <span className={`size-2 rounded-full ${open ? "bg-lagoon" : "bg-accent"}`} />
            {open ? "L'outil est ouvert aux salariés" : "L'outil est fermé : toi et les autres administrateurs seulement"}
          </h2>
          <p className="text-[13px] text-muted">{open ? "Chaque salarié peut se connecter avec son compte Google BMS et voit son espace, ses documents et son équipe." : "Aucun salarié ne peut se connecter, même avec son compte Google BMS. Prends le temps de vérifier les soldes, les contrats et les fiches, puis ouvre."}</p>
        </div>
        {open ? <ActionButton action={setAccessOpen.bind(null, false)} label="Refermer l'outil" confirm="Refermer l'outil ? Les salariés connectés seront déconnectés." /> : <ActionButton action={setAccessOpen.bind(null, true)} label="Ouvrir aux salariés" className="btn-primary" confirm="Ouvrir l'outil à tous les salariés ? Ils verront leurs soldes et leurs documents." />}
      </section>
      <section className="card rise mb-6 p-5 md:p-6">
        <h2 className="h2 mb-1">Droits d'accès</h2>
        <p className="mb-4 max-w-3xl text-[13px] text-muted">
          Tout le monde est <b>salarié</b> par défaut (son espace, ses demandes, son équipe s'il est manager). <b>RH</b> : voit tous les salariés, leurs fiches, soldes et documents. <b>Administrateur</b> : RH + ces réglages. <b>Accès Finance</b> (CFO) : voit toutes les notes de frais, télécharge les justificatifs et marque les remboursements, sans voir les dossiers RH.
        </p>
        <ul className="divide-y divide-line border-y border-line">
          {privileged.map((p) => (
            <li key={p.id} className="py-2.5">
              <ActionForm action={setAccess} submit="Enregistrer" buttonClass="btn-secondary btn-sm" className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <input type="hidden" name="id" value={p.id} />
                <div className="flex min-w-[220px] flex-1 items-center gap-2.5">
                  <Avatar name={p.name} size={32} photo={photo(p.id)} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {p.name}
                      {p.id === me.id && <span className="ml-1.5 font-normal text-muted">(toi)</span>}
                    </div>
                    <div className="truncate text-[12px] text-muted">{cleanTitle(p.jobTitle) || "—"}</div>
                  </div>
                </div>
                <select name="role" defaultValue={p.role} className="input !w-auto !py-1.5" aria-label={`Droits de ${p.name}`}>
                  {roleOptions}
                </select>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="finance" defaultChecked={p.finance} className="size-4 accent-brand" />
                  Accès Finance
                </label>
              </ActionForm>
            </li>
          ))}
        </ul>
        <ActionForm action={setAccess} submit="Donner ces droits" reset className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <select name="id" defaultValue="" className="input !w-auto min-w-[220px] flex-1 !py-1.5" aria-label="Personne à qui donner des droits">
            <option value="" disabled>
              Ajouter quelqu'un…
            </option>
            {staff
              .filter((p) => p.role === "SALARIE" && !p.finance)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
          <select name="role" defaultValue="SALARIE" className="input !w-auto !py-1.5" aria-label="Niveau de droits">
            {roleOptions}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="finance" className="size-4 accent-brand" />
            Accès Finance
          </label>
        </ActionForm>
      </section>
      <section className="card rise mb-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="h2 mb-1">Photos de profil</h2>
            <p className="text-[13px] text-muted">
              {withPhoto} salarié{withPhoto > 1 ? "s ont" : " a"} une photo sur {staff.length}. La reprise copie les portraits de la page équipe du site web et les rattache par prénom, équipe et poste. Une photo déposée à la main n'est jamais remplacée. Chacun peut ensuite changer la sienne dans Mon profil.
            </p>
          </div>
          <ActionButton action={importSitePhotos} label="Reprendre les photos du site" className="btn-secondary" confirm="Reprendre les portraits depuis le site web ? Cela peut prendre une minute." />
        </div>
        {waitingPhotos.length > 0 && (
          <>
            <h3 className="mt-5 mb-2 text-[13px] font-semibold">
              {waitingPhotos.length} photo{waitingPhotos.length > 1 ? "s" : ""} à associer à la main
            </h3>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {waitingPhotos.map((w) => (
                <li key={w.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/photos/${w.id}?attente=1`} alt="" width={56} height={56} className="size-14 shrink-0 rounded-full bg-page object-cover object-top" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 truncate text-[13px] font-medium" title={w.label}>
                      {w.label}
                    </div>
                    <ActionForm action={assignPhoto} submit="Associer" buttonClass="btn-secondary btn-sm" className="flex items-center gap-2">
                      <input type="hidden" name="photoId" value={w.id} />
                      <select name="userId" defaultValue="" className="input min-w-0 flex-1 !py-1.5 text-[13px]" aria-label={`Personne sur la photo ${w.label}`}>
                        <option value="" disabled>
                          Qui est-ce ?
                        </option>
                        <optgroup label="Sans photo">
                          {noPhoto.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Ont déjà une photo (elle sera remplacée)">
                          {staff
                            .filter((p) => photo(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </ActionForm>
                    <ActionButton action={discardPhoto.bind(null, w.id)} label="Écarter cette photo" className="mt-1 text-[12px] text-muted hover:text-ink hover:underline" />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="card rise mb-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="h2 mb-1">Reprise Factorial</h2>
            <p className="text-sm text-muted">
              Dépose le classeur « export complet » de Factorial. Les nouveaux salariés sont ajoutés ; les absences et les soldes de congés sont mis à jour. Les fiches déjà présentes ici (poste, équipe, manager, accès) ne sont plus modifiées par la reprise : elles se gèrent dans BMS Team.
            </p>
            {imported ? (
              <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
                <b>Données Factorial du {formatStamp(imported.at)}.</b>
                {imported.report && (
                  <>
                    {" "}
                    {imported.report.employees} salariés, {imported.report.absences} absences, {imported.report.balances} soldes {imported.report.balancesYear}.
                    {imported.report.aligned.length > 0 && ` ${imported.report.aligned.length} solde(s) recalé(s) d'un demi-jour sur Factorial (arrondi du prorata) : ${imported.report.aligned.map((a) => `${a.name} ${a.delta > 0 ? "+" : ""}${a.delta.toLocaleString("fr-FR")}`).join(", ")}.`}
                    {Object.entries(imported.report.skipped).length > 0 && ` Lignes non reprises : ${Object.entries(imported.report.skipped).map(([k, v]) => `${v} × ${k}`).join(" ; ")}.`}
                  </>
                )}
              </p>
            ) : (
              <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Aucune reprise pour l'instant. La première supprime les comptes de démonstration.</p>
            )}
          </div>
          <ActionForm action={importFromFactorial} submit="Lancer la reprise" pendingLabel="Reprise en cours…" className="grid w-full max-w-sm gap-2">
            <label className="label !mb-0" htmlFor="imp-file">
              Classeur Factorial (.xlsx)
            </label>
            <input id="imp-file" name="file" type="file" accept=".xlsx" required className="input text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-soft file:px-3 file:py-1 file:text-[13px] file:font-semibold" />
            <label className="label !mb-0" htmlFor="imp-stamp">
              Date et heure de l'export
            </label>
            <input id="imp-stamp" name="stamp" type="datetime-local" defaultValue={nowLocal} className="input" />
          </ActionForm>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card rise p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className="h2 mb-4">Règles de congés</h2>
          <ActionForm action={saveSettings} submit="Enregistrer les règles" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key}>
                  <label className="label" htmlFor={f.key}>
                    {f.label}
                  </label>
                  <input id={f.key} name={f.key} defaultValue={settings[f.key].replace(".", ",")} inputMode="decimal" className="input" />
                  {f.hint && <p className="mt-1 text-[12px] text-muted">{f.hint}</p>}
                </div>
              ))}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="lastWednesdayOff" defaultChecked={settings.lastWednesdayOff === "1"} className="mt-0.5 size-4 accent-brand" />
              <span>
                <b>Après-midi offerte le dernier mercredi du mois.</b> Elle apparaît dans les calendriers et n'est pas décomptée des congés.
              </span>
            </label>
            <div className={`rounded-2xl p-4 ${settings.mailEnabled === "1" && smtpConfigured ? "bg-emerald-50" : "bg-teal-50"}`}>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="mailEnabled" defaultChecked={settings.mailEnabled === "1"} className="mt-0.5 size-4 accent-brand" />
                <span>
                  <b>Envoyer réellement les e-mails.</b> Tant que cette case est décochée, les messages sont seulement enregistrés dans Vue RH › Messages.
                  {!smtpConfigured && <span className="mt-1 block text-teal-900">Aucun serveur d'envoi n'est configuré pour l'instant : même cochée, rien ne partira.</span>}
                </span>
              </label>
            </div>
          </ActionForm>
        </section>

        <section className="card rise p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Jours fériés</h2>
          <p className="mb-3 text-[13px] text-muted">Ils ne sont pas décomptés des congés. Pour déplacer une date (Eid-Ul-Fitr), supprime-la puis ajoute la bonne.</p>
          <ActionForm action={saveHoliday} submit="Ajouter" reset className="mb-3 grid gap-2 sm:grid-cols-[150px_1fr_auto]">
            <input name="date" type="date" className="input" required aria-label="Date" />
            <input name="name" className="input" placeholder="Nom du jour férié" required />
          </ActionForm>
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto text-sm">
            {holidays.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <b className="capitalize">{h.date.toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" })}</b> {formatDate(h.date)} · <span className="text-muted">{h.name}</span>
                </span>
                <ActionButton action={deleteHoliday.bind(null, h.id)} label="Supprimer" className="text-[13px] font-semibold text-rose-700 hover:underline" />
              </li>
            ))}
          </ul>
        </section>

        <section className="card rise p-5 md:p-6" style={{ "--i": 3 } as React.CSSProperties}>
          <h2 className="h2 mb-3">Types d'absence</h2>
          <div className="space-y-3">
            {types.map((t) => (
              <ActionForm key={t.id} action={saveLeaveType} submit="OK" className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-3" buttonClass="btn-secondary btn-sm">
                <input type="hidden" name="id" value={t.id} />
                <input type="color" name="color" defaultValue={t.color} className="size-9 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Couleur" />
                <input name="name" defaultValue={t.name} className="input !w-auto min-w-0 flex-1" />
                <label className="flex items-center gap-1.5 text-[13px]">
                  <input type="checkbox" name="attachment" defaultChecked={t.attachment} className="size-4 accent-brand" />
                  Justificatif
                </label>
                <label className="flex items-center gap-1.5 text-[13px]">
                  <input type="checkbox" name="active" defaultChecked={t.active} className="size-4 accent-brand" />
                  Actif
                </label>
              </ActionForm>
            ))}
          </div>
        </section>

        <section className="card rise p-5 md:p-6" style={{ "--i": 4 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Journal</h2>
          <p className="mb-3 text-[13px] text-muted">Qui a fait quoi : validations, ajustements, documents ouverts par la RH, exports.</p>
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto text-[13px]">
            {logs.map((l) => (
              <li key={l.id} className="py-2">
                <b>{l.action}</b> · {l.actor}
                <span className="block text-muted">
                  {l.createdAt.toLocaleString("fr-FR", { timeZone: "Indian/Mauritius", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {l.detail ? ` · ${l.detail}` : ""}
                </span>
              </li>
            ))}
            {logs.length === 0 && <li className="py-4 text-muted">Rien pour l'instant.</li>}
          </ul>
        </section>
      </div>
    </>
  );
}
