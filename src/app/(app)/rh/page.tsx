import { photoOf } from "@/lib/photos";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { BulkUpload } from "@/components/BulkUpload";
import { EmployeesTable } from "@/components/EmployeesTable";
import { PendingDocuments } from "@/components/PendingDocuments";
import { CountUp } from "@/components/Gauge";
import { Avatar, PageHeader, StatusBadge, Tabs, TypeChip, fr } from "@/components/ui";
import { saveEmployee } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { isFinance } from "@/lib/expenses";
import { profileCompletion, profileMissing } from "@/lib/profile";
import { db } from "@/lib/db";
import { mailLive, smtpConfigured } from "@/lib/email";
import { hrRows } from "@/lib/hr";
import { MONTHS, addDays, formatDate, formatRange, fullMonths, today as currentDay, utc, ymd, cleanTitle } from "@/lib/rules";
import { loadContext } from "@/lib/settings";
import { daysWithin } from "@/lib/stats";
import { HrStats } from "@/components/HrStats";

const VIEWS = ["mois", "soldes", "stats", "salaries", "documents", "messages"] as const;

export default async function HrPage({ searchParams }: { searchParams: Promise<{ vue?: string; mois?: string; annee?: string }> }) {
  const user = await requireUser(["ADMIN", "RH"]);
  const params = await searchParams;
  const view = VIEWS.find((v) => v === params.vue) ?? "mois";
  const now = currentDay();
  const ctx = await loadContext();
  const pending = await db.leaveRequest.count({
    where: { status: "EN_ATTENTE" },
  });
  const year = /^\d{4}$/.test(params.annee ?? "") ? Number(params.annee) : now.getUTCFullYear();

  return (
    <>
      <PageHeader title="Vue RH" subtitle="Absences, soldes et salariés de toute l'entreprise.">
        <a href={`/rh/export?annee=${year}`} className="btn-primary">
          Export Excel {year}
        </a>
      </PageHeader>
      <Tabs
        current={view}
        tabs={[
          { key: "mois", label: "Absences du mois", href: "/rh" },
          { key: "soldes", label: "Soldes", href: "/rh?vue=soldes" },
          { key: "stats", label: "Statistiques", href: "/rh?vue=stats" },
          { key: "salaries", label: "Salariés", href: "/rh?vue=salaries" },
          {
            key: "documents",
            label: "Dépôt de documents",
            href: "/rh?vue=documents",
          },
          { key: "messages", label: "Messages", href: "/rh?vue=messages" },
        ]}
      />
      {view === "mois" && <MonthView mois={params.mois} pending={pending} holidays={ctx.holidays} rules={ctx.rules} />}
      {view === "soldes" && <BalancesView year={year} rules={ctx.rules} />}
      {view === "stats" && <HrStats year={year} holidays={ctx.holidays} rules={ctx.rules} />}
      {view === "salaries" && <EmployeesView />}
      {view === "documents" && <DocumentsView />}
      {view === "messages" && <MessagesView finance={isFinance(user)} />}
    </>
  );
}

async function MonthView({ mois, pending, holidays, rules }: { mois?: string; pending: number; holidays: ReadonlySet<string>; rules: Parameters<typeof hrRows>[1] }) {
  const photo = await photoOf();
  const now = currentDay();
  const match = /^(\d{4})-(\d{2})$/.exec(mois ?? "");
  const first = match ? utc(Number(match[1]), Number(match[2]) - 1, 1) : utc(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const last = addDays(utc(first.getUTCFullYear(), first.getUTCMonth() + 1, 1), -1);
  const shift = (n: number) => ymd(utc(first.getUTCFullYear(), first.getUTCMonth() + n, 1)).slice(0, 7);
  const [rows, outToday, employees] = await Promise.all([
    db.leaveRequest.findMany({
      where: {
        status: { in: ["APPROUVEE", "EN_ATTENTE"] },
        startDate: { lte: last },
        endDate: { gte: first },
      },
      include: {
        user: { include: { team: true } },
        type: true,
        documents: { select: { id: true } },
      },
      orderBy: [{ startDate: "asc" }],
    }),
    db.leaveRequest.count({
      where: {
        status: "APPROUVEE",
        startDate: { lte: now },
        endDate: { gte: now },
        type: { counter: { not: "TELETRAVAIL" } },
      },
    }),
    db.user.count({ where: { active: true } }),
  ]);
  // Une absence à cheval sur plusieurs mois ne compte ici que pour ses jours dans le mois affiché.
  const inMonth = new Map(rows.map((r) => [r.id, daysWithin(r, first, last, holidays, rules)]));
  const sum = (counter: string) => rows.filter((r) => r.type.counter === counter && r.status === "APPROUVEE").reduce((s, r) => s + inMonth.get(r.id)!, 0);
  const kpis = [
    {
      label: "Demandes en attente",
      value: pending,
      href: "/validations",
      tone: pending ? "text-accent" : "text-brand",
    },
    {
      label: "Absents aujourd'hui",
      value: outToday,
      hint: `sur ${employees} salariés`,
      tone: "text-brand",
    },
    {
      label: "Jours de congé ce mois",
      value: sum("CONGES"),
      tone: "text-lagoon",
    },
    {
      label: "Jours d'arrêt maladie ce mois",
      value: sum("MALADIE"),
      tone: "text-hibiscus",
    },
  ];
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((k, i) => {
          const body = (
            <div className="card lift rise h-full p-5" style={{ "--i": i + 1 } as React.CSSProperties}>
              <div className="text-[13px] text-muted">{k.label}</div>
              <div className="display mt-2 text-[36px] leading-none text-ink">
                <CountUp value={k.value} />
              </div>
              {k.hint && <div className="mt-1 text-[13px] text-muted">{k.hint}</div>}
            </div>
          );
          return k.href ? (
            <Link key={k.label} href={k.href}>
              {body}
            </Link>
          ) : (
            <div key={k.label}>{body}</div>
          );
        })}
      </div>
      <section className="card rise overflow-hidden" style={{ "--i": 5 } as React.CSSProperties}>
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h2 className="h2 capitalize">
            {MONTHS[first.getUTCMonth()]} {first.getUTCFullYear()}
          </h2>
          <div className="flex gap-2">
            <Link href={`/rh?mois=${shift(-1)}`} scroll={false} className="btn-secondary btn-sm">
              ‹ Mois précédent
            </Link>
            <Link href={`/rh?mois=${shift(1)}`} scroll={false} className="btn-secondary btn-sm">
              Mois suivant ›
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-y border-line bg-page">
              <tr>
                <th className="th pl-5">Salarié</th>
                <th className="th">Type</th>
                <th className="th">Dates</th>
                <th className="th text-right">Jours dans le mois</th>
                <th className="th">Statut</th>
                <th className="th">Justificatif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="transition-colors hover:bg-page">
                  <td className="td pl-5">
                    <Link href={`/rh/salaries/${r.userId}`} className="flex items-center gap-2.5 font-semibold hover:text-brand">
                      <Avatar name={r.user.name} size={28} photo={photo(r.userId)} />
                      <span>
                        {r.user.name}
                        <span className="block text-[12px] font-normal text-muted">{r.user.team?.name}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="td">
                    <TypeChip name={r.type.name} color={r.type.color} />
                  </td>
                  <td className="td first-letter:uppercase">{formatRange(r.startDate, r.endDate, r.part)}</td>
                  <td className="td text-right font-semibold whitespace-nowrap">
                    {fr(inMonth.get(r.id)!)}
                    {inMonth.get(r.id) !== Number(r.days) && <span className="block text-[12px] font-normal text-muted">sur {fr(Number(r.days))} au total</span>}
                  </td>
                  <td className="td">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="td">
                    {r.documents.map((d) => (
                      <a key={d.id} href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="link">
                        Ouvrir
                      </a>
                    ))}
                    {r.type.attachment && !r.documents.length && Number(r.days) > 3 && r.source !== "FACTORIAL" && <span className="badge-amber">Manquant</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-8 text-center text-sm text-muted">Aucune absence ce mois-ci.</p>}
        </div>
      </section>
    </>
  );
}

async function BalancesView({ year, rules }: { year: number; rules: Parameters<typeof hrRows>[1] }) {
  const rows = await hrRows(year, rules);
  const toPay = rows.filter((r) => r.surplus > 0 && r.wraCovered);
  return (
    <>
      <div className="rise mb-4 flex flex-wrap items-center gap-2" style={{ "--i": 1 } as React.CSSProperties}>
        {[year - 1, year, year + 1].map((y) => (
          <Link key={y} href={`/rh?vue=soldes&annee=${y}`} scroll={false} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${y === year ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`}>
            {y}
          </Link>
        ))}
        <span className="ml-2 text-[13px] text-muted">
          Fin d'année : {fr(rules.carryOverMax)} j au plus passent sur l'année suivante.
          {toPay.length > 0 && ` ${toPay.length} salarié${toPay.length > 1 ? "s" : ""} couvert${toPay.length > 1 ? "s" : ""} par le Workers' Rights Act dépasse${toPay.length > 1 ? "nt" : ""} : ces jours sont à payer.`}
        </span>
      </div>
      <section className="card rise overflow-x-auto" style={{ "--i": 2 } as React.CSSProperties}>
        <table className="w-full">
          <thead className="border-b border-line bg-page">
            <tr>
              <th className="th pl-5">Salarié</th>
              <th className="th text-right">Droit</th>
              <th className="th text-right">Report</th>
              <th className="th text-right">Ajust.</th>
              <th className="th text-right">Pris</th>
              <th className="th text-right">En attente</th>
              <th className="th text-right">Disponible</th>
              <th className="th text-right">Fin d'année</th>
              <th className="th text-right">Télétravail</th>
              <th className="th pr-5 text-right" title="Visible par la RH seulement">
                Maladie en banque
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => {
              const s = r.summary;
              return (
                <tr key={r.id} className="transition-colors hover:bg-page">
                  <td className="td pl-5">
                    <Link href={`/rh/salaries/${r.id}`} className="font-semibold hover:text-brand">
                      {r.name}
                    </Link>
                    <span className="block text-[12px] text-muted">
                      {r.team}
                      {r.endDate ? ` · sortie le ${formatDate(r.endDate)}` : ""}
                    </span>
                  </td>
                  {s.unlimited ? (
                    <td className="td text-right text-muted" colSpan={7}>
                      Illimité · {fr(s.leave.taken)} j pris
                    </td>
                  ) : (
                    <>
                      <td className="td text-right">{fr(s.leave.entitlement)}</td>
                      <td className="td text-right">{fr(s.leave.carried)}</td>
                      <td className="td text-right">{s.leave.credits ? fr(s.leave.credits) : ""}</td>
                      <td className="td text-right">{fr(s.leave.taken)}</td>
                      <td className="td text-right">{s.leave.pending ? fr(s.leave.pending) : ""}</td>
                      <td className={`td text-right text-[15px] font-bold ${s.leave.available < 0 ? "text-rose-700" : "text-ink"}`}>{fr(s.leave.available)}</td>
                      <td className="td text-right text-[13px]">
                        {r.surplus > 0 ? (
                          <span className={r.wraCovered ? "badge-amber" : "badge-gray"}>
                            {fr(r.surplus)} j {r.wraCovered ? "à payer" : "perdus"}
                          </span>
                        ) : (
                          <span className="text-muted">{fr(r.carry)} reportés</span>
                        )}
                      </td>
                    </>
                  )}
                  <td className="td text-right">{s.unlimited ? "" : `${fr(s.remote.taken + s.remote.pending)} / ${fr(s.remote.quota)}`}</td>
                  <td className={`td pr-5 text-right ${s.sick.left < 0 ? "font-semibold text-rose-700" : ""}`}>{s.unlimited ? "" : fr(s.sick.left)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

async function EmployeesView() {
  const photo = await photoOf();
  const now = currentDay();
  const [people, teams] = await Promise.all([
    db.user.findMany({
      orderBy: { name: "asc" },
      include: {
        team: true,
        manager: { select: { name: true } },
        _count: {
          select: {
            documents: { where: { kind: { in: ["CONTRAT", "AVENANT"] } } },
          },
        },
      },
    }),
    db.team.findMany({ orderBy: { name: "asc" } }),
  ]);
  // Comme dans Factorial : le mois en cours et les deux mois précédents.
  const since = addDays(utc(now.getUTCFullYear(), now.getUTCMonth() - 2, 1), -1);
  const present = (p: (typeof people)[number], at: Date) => Boolean(p.startDate && p.startDate <= at && (!p.endDate || p.endDate >= at)) || (!p.startDate && p.active);
  const current = people.filter((p) => p.active && present(p, now));
  const hires = people.filter((p) => p.startDate && p.startDate > since && p.startDate <= now).length;
  const leavers = people.filter((p) => p.endDate && p.endDate > since && p.endDate <= now).length;
  const arriving = people.filter((p) => p.active && p.startDate && p.startDate > now);
  const seniority = current.filter((p) => p.startDate).map((p) => fullMonths(p.startDate!, now));
  const average = seniority.length ? seniority.reduce((s, m) => s + m, 0) / seniority.length / 12 : 0;
  // Effectif à la fin de chacun des douze derniers mois.
  const points = Array.from({ length: 12 }, (_, i) => {
    const end = i === 11 ? now : addDays(utc(now.getUTCFullYear(), now.getUTCMonth() - 10 + i, 1), -1);
    return {
      label: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][end.getUTCMonth()],
      value: people.filter((p) => p.startDate && present(p, end)).length,
    };
  });
  const max = Math.max(...points.map((p) => p.value), 1);
  const min = Math.min(...points.map((p) => p.value));
  const y = (v: number) => 70 - ((v - min * 0.9) / (max - min * 0.9 || 1)) * 60;
  const line = points.map((p, i) => `${(i / 11) * 600},${y(p.value)}`).join(" ");
  const managers = people.filter((p) => p.active);

  const rows = people.map((p) => ({
    id: p.id,
    name: p.name,
    jobTitle: cleanTitle(p.jobTitle),
    team: p.team?.name ?? "",
    manager: p.manager?.name ?? "",
    start: p.startDate ? ymd(p.startDate) : "",
    end: p.endDate ? ymd(p.endDate) : "",
    months: p.startDate ? fullMonths(p.startDate, p.endDate && p.endDate < now ? p.endDate : now) : -1,
    status: (!p.active || (p.endDate && p.endDate < now) ? "parti" : p.startDate && p.startDate > now ? "avenir" : "actif") as "actif" | "avenir" | "parti",
    role: p.role,
    policy: p.policy,
    contract: p._count.documents > 0,
    profile: profileCompletion(p),
    profileMissing: profileMissing(p),
    photo: photo(p.id),
  }));

  return (
    <>
      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="card rise p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="flex flex-wrap gap-x-12 gap-y-3">
            {[
              {
                label: arriving.length ? `Effectif, dont ${arriving.length} à venir` : "Effectif",
                value: current.length + arriving.length,
                tone: "text-brand",
              },
              { label: "Arrivées (3 mois)", value: hires, tone: "text-lagoon" },
              {
                label: "Départs (3 mois)",
                value: leavers,
                tone: "text-hibiscus",
              },
              {
                label: "Ancienneté moyenne",
                value: Math.round(average * 2) / 2,
                tone: "text-ink",
                unit: " ans",
              },
            ].map((k) => (
              <div key={k.label}>
                <div className="text-[13px] text-muted">{k.label}</div>
                <div className="display text-[36px] leading-none text-ink">
                  <CountUp value={k.value} />
                  {k.unit && <span className="text-xl">{k.unit}</span>}
                </div>
              </div>
            ))}
          </div>
          <svg viewBox="0 0 600 96" className="mt-4 w-full" role="img" aria-label="Effectif sur les douze derniers mois">
            <defs>
              <linearGradient id="headcount" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#0fa89b" stopOpacity="0.35" />
                <stop offset="1" stopColor="#0fa89b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={`0,80 ${line} 600,80`} fill="url(#headcount)" />
            <polyline points={line} fill="none" stroke="#0fa89b" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) => (
              <g key={i}>
                <circle cx={(i / 11) * 600} cy={y(p.value)} r="3" fill="#fff" stroke="#0fa89b" strokeWidth="2">
                  <title>{`${p.label} : ${p.value}`}</title>
                </circle>
                <text x={Math.min(588, Math.max(12, (i / 11) * 600))} y="94" textAnchor="middle" fontSize="10" fill="#5e5269">
                  {p.label}
                </text>
              </g>
            ))}
          </svg>
        </section>
        <section className="card rise p-5 md:p-6" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="h2 mb-2">Ils arrivent bientôt</h2>
          {arriving.length === 0 ? (
            <p className="text-sm text-muted">Aucune arrivée prévue.</p>
          ) : (
            <ul className="divide-y divide-line">
              {arriving
                .sort((a, b) => a.startDate!.getTime() - b.startDate!.getTime())
                .slice(0, 5)
                .map((p) => (
                  <li key={p.id}>
                    <Link href={`/rh/salaries/${p.id}`} className="flex items-center gap-3 py-2 hover:text-brand">
                      <Avatar name={p.name} size={32} photo={photo(p.id)} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-sm">{p.name}</b>
                        <span className="block truncate text-[12px] text-muted">{[p.jobTitle, p.team?.name].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="badge-blue">{formatDate(p.startDate!, false)}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>

      <EmployeesTable rows={rows} teams={teams.map((t) => t.name)} today={ymd(now)} />

      <details className="card rise mt-6 p-5 md:p-6">
        <summary className="h2 cursor-pointer list-none">+ Ajouter un salarié</summary>
        <ActionForm action={saveEmployee} submit="Ajouter" reset className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" buttonClass="btn-primary self-end">
          <div>
            <label className="label">Prénom et nom</label>
            <input name="name" className="input" required />
          </div>
          <div>
            <label className="label">E-mail BMS</label>
            <input name="email" type="email" className="input" required placeholder="prenom.nom@bms-inter.com" />
          </div>
          <div>
            <label className="label">Poste</label>
            <input name="jobTitle" className="input" />
          </div>
          <div>
            <label className="label">Équipe</label>
            <input name="team" className="input" list="teams" />
            <datalist id="teams">
              {teams.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label">Manager</label>
            <select name="managerId" className="input">
              <option value="">Aucun</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Date d'entrée</label>
            <input name="startDate" type="date" className="input" required />
          </div>
          <div>
            <label className="label">Règles de congés</label>
            <select name="policy" className="input">
              <option value="STANDARD">Salarié (22 jours)</option>
              <option value="STAGIAIRE">Stagiaire (1 jour par mois)</option>
              <option value="DIRECTION">Direction (illimité)</option>
            </select>
          </div>
        </ActionForm>
      </details>
    </>
  );
}

async function DocumentsView() {
  const [people, counts, pending] = await Promise.all([
    db.user
      .findMany({
        orderBy: [{ active: "desc" }, { name: "asc" }],
        select: { id: true, name: true, active: true },
      })
      .then((list) =>
        list.map((u) => ({
          id: u.id,
          name: u.active ? u.name : `${u.name} (parti·e)`,
          former: !u.active,
        })),
      ),
    db.document.groupBy({
      by: ["kind"],
      where: { published: true },
      _count: true,
    }),
    db.document.findMany({
      where: { published: false },
      orderBy: [{ user: { name: "asc" } }, { createdAt: "asc" }],
      select: {
        id: true,
        kind: true,
        title: true,
        filename: true,
        userId: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  const n = (kind: string) => counts.find((c) => c.kind === kind)?._count ?? 0;
  // Contrôle : chaque salarié présent a-t-il au moins un contrat rangé (visible ou encore à vérifier) ?
  const perPerson = await db.document.groupBy({ by: ["userId", "kind"], _count: true });
  const has = (id: string, kind: string) => perPerson.some((d) => d.userId === id && d.kind === kind);
  const present = people.filter((p) => !p.former);
  const without = present.filter((p) => !has(p.id, "CONTRAT"));
  const nothing = without.filter((p) => !perPerson.some((d) => d.userId === p.id && d.kind !== "JUSTIFICATIF"));
  return (
    <>
      <p className="rise mb-4 text-sm text-muted">
        Visibles par les salariés : {n("CONTRAT")} contrats, {n("AVENANT")} avenants, {n("AUTRE")} autres documents, {n("JUSTIFICATIF")} justificatifs.
      </p>
      <BulkUpload people={people} />
      <PendingDocuments
        documents={pending.map((d) => ({
          id: d.id,
          kind: d.kind,
          label: d.title || d.filename,
          userId: d.userId,
          owner: d.user.name,
        }))}
        people={people}
      />
      <section className="card rise mt-6 p-5 md:p-6" style={{ "--i": 3 } as React.CSSProperties}>
        <h2 className="h2 mb-1">Contrôle : un contrat par salarié</h2>
        <p className="mb-4 max-w-3xl text-sm text-muted">
          {present.length - without.length} salarié{present.length - without.length > 1 ? "s" : ""} présent{present.length - without.length > 1 ? "s" : ""} sur {present.length} {present.length - without.length > 1 ? "ont" : "a"} au moins un document classé « Contrat » (visible ou encore à vérifier). Un contrat rangé par erreur en « Autre » ne compte pas : ouvre la fiche pour corriger.
        </p>
        {without.length === 0 ? (
          <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">Tout le monde a son contrat.</p>
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold text-amber-800">
              {without.length} sans contrat{nothing.length > 0 ? `, dont ${nothing.length} sans aucun document` : ""} :
            </p>
            <ul className="flex flex-wrap gap-2">
              {without.map((p) => (
                <li key={p.id}>
                  <Link href={`/rh/salaries/${p.id}`} className={`inline-block rounded-full border px-3 py-1 text-[13px] hover:border-brand ${nothing.includes(p) ? "border-amber-400 bg-amber-50" : "border-line bg-white"}`} title={nothing.includes(p) ? "Aucun document" : "A d'autres documents, mais pas de contrat"}>
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-muted">En jaune : aucun document du tout. En blanc : des documents, mais aucun classé « Contrat ».</p>
          </>
        )}
      </section>
    </>
  );
}

async function MessagesView({ finance }: { finance: boolean }) {
  // Les messages sur les notes de frais (montants, motifs) ne sont lus que par la Finance.
  const [logs, live] = await Promise.all([db.emailLog.findMany({ where: finance ? {} : { NOT: { subject: { contains: "frais", mode: "insensitive" } } }, orderBy: { createdAt: "desc" }, take: 60 }), mailLive()]);
  return (
    <>
      <p className={`rise mb-4 rounded-2xl px-4 py-3 text-sm ${live ? "bg-emerald-50 text-emerald-900" : "bg-teal-50 text-teal-900"}`}>
        {live ? (
          <b>L'envoi est activé : les messages partent réellement.</b>
        ) : (
          <>
            <b>Aucun message ne part.</b> Ils sont seulement enregistrés ici, pour vérifier ce que l'outil enverrait. {smtpConfigured ? "Un administrateur peut activer l'envoi dans Réglages." : "Il faudra renseigner un serveur d'envoi, puis l'activer dans Réglages."}
          </>
        )}
      </p>
      <section className="card rise divide-y divide-line" style={{ "--i": 1 } as React.CSSProperties}>
        {logs.length === 0 && <p className="p-8 text-center text-sm text-muted">Aucun message pour l'instant.</p>}
        {logs.map((m) => (
          <details key={m.id} className="group px-5 py-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
              <span className={m.status === "ENVOYE" ? "badge-green" : m.status === "ERREUR" ? "badge-red" : "badge-gray"}>{m.status === "ENVOYE" ? "Envoyé" : m.status === "ERREUR" ? "Erreur" : "Enregistré"}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.subject}</span>
              <span className="text-[13px] text-muted">
                à {m.to} ·{" "}
                {m.createdAt.toLocaleString("fr-FR", {
                  timeZone: "Indian/Mauritius",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </summary>
            <pre className="mt-3 rounded-2xl bg-page p-4 font-sans text-[13px] whitespace-pre-wrap text-ink">{m.body}</pre>
            {m.error && <p className="mt-2 text-[13px] text-rose-700">{m.error}</p>}
          </details>
        ))}
      </section>
    </>
  );
}
