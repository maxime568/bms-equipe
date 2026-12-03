import { photoOf } from "@/lib/photos";
import { cancelExpense, unpayExpense } from "@/app/actions";
import { ActionButton } from "@/components/ActionForm";
import { ExpenseDialog, PayButton } from "@/components/ExpenseDialog";
import { Avatar, Empty, PageHeader, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_STATUS, formatAmount, formatTotal, isFinance } from "@/lib/expenses";
import { formatDate, today, utc, ymd } from "@/lib/rules";

const FIELDS = {
  id: true,
  date: true,
  amount: true,
  currency: true,
  category: true,
  description: true,
  status: true,
  decisionNote: true,
  decidedAt: true,
  paidAt: true,
  createdAt: true,
} as const;

function Receipt({ id }: { id: string }) {
  return (
    <a href={`/api/frais/${id}`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
      Justificatif
    </a>
  );
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ vue?: string; annee?: string }> }) {
  const photo = await photoOf();
  const user = await requireUser();
  const finance = isFinance(user);
  const params = await searchParams;
  const view = finance && (params.vue === "finance" || params.vue === "toutes") ? params.vue : "mes";
  const now = today();
  const year = /^\d{4}$/.test(params.annee ?? "") ? Number(params.annee) : now.getUTCFullYear();
  const [manager, toReimburse] = await Promise.all([
    user.managerId && user.policy !== "DIRECTION"
      ? db.user.findUnique({
          where: { id: user.managerId },
          select: { name: true },
        })
      : null,
    finance ? db.expense.count({ where: { status: "VALIDEE" } }) : 0,
  ]);

  const header = (
    <>
      <PageHeader title="Notes de frais" subtitle={view === "mes" ? "Dépose ton ticket ou ta facture : ton manager valide, la Finance rembourse." : "Toutes les notes validées par les managers arrivent ici."}>
        {view !== "mes" && (
          <a href={`/frais/export?annee=${year}`} className="btn-primary">
            Export Excel {year}
          </a>
        )}
        <ExpenseDialog today={ymd(now)} approver={manager?.name ?? null} />
      </PageHeader>
      {finance && (
        <Tabs
          current={view}
          tabs={[
            { key: "mes", href: "/frais", label: "Mes notes" },
            {
              key: "finance",
              href: "/frais?vue=finance",
              label: "À rembourser",
              count: toReimburse,
            },
            {
              key: "toutes",
              href: "/frais?vue=toutes",
              label: "Toutes les notes",
            },
          ]}
        />
      )}
    </>
  );

  /* ------------------------------------------------ Finance : à rembourser, regroupé par salarié */
  if (view === "finance") {
    const [validated, waiting, paid] = await Promise.all([
      db.expense.findMany({
        where: { status: "VALIDEE" },
        orderBy: [{ date: "asc" }],
        select: {
          ...FIELDS,
          user: { select: { id: true, name: true, jobTitle: true } },
          decidedBy: { select: { name: true } },
        },
      }),
      db.expense.findMany({
        where: { status: "EN_ATTENTE" },
        select: { amount: true, currency: true },
      }),
      db.expense.findMany({
        where: { status: "REMBOURSEE" },
        orderBy: { paidAt: "desc" },
        take: 10,
        select: { ...FIELDS, user: { select: { name: true } } },
      }),
    ]);
    const people = [...new Map(validated.map((e) => [e.user.id, e.user])).values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
    return (
      <>
        {header}
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="card rise p-5">
            <div className="text-sm text-muted">À rembourser</div>
            <div className="display mt-1 text-[26px] leading-tight text-ink">{formatTotal(validated)}</div>
            <div className="mt-1 text-[13px] text-muted">
              {validated.length === 1 ? "1 note" : `${validated.length} notes`} · {people.length === 1 ? "1 personne" : `${people.length} personnes`}
            </div>
          </div>
          <div className="card rise p-5" style={{ "--i": 1 } as React.CSSProperties}>
            <div className="text-sm text-muted">Encore chez les managers</div>
            <div className="display mt-1 text-[26px] leading-tight">{formatTotal(waiting)}</div>
            <div className="mt-1 text-[13px] text-muted">{waiting.length === 1 ? "1 note en attente de validation" : `${waiting.length} notes en attente de validation`}</div>
          </div>
          <div className="card rise flex flex-col justify-center p-5" style={{ "--i": 2 } as React.CSSProperties}>
            {validated.length > 1 ? <PayButton ids={validated.map((e) => e.id)} label="Tout marquer remboursé" confirm={`Marquer les ${validated.length} notes comme remboursées ?`} className="btn-primary" /> : <p className="text-sm text-muted">Marque une note « remboursée » une fois le virement fait : le salarié est prévenu.</p>}
          </div>
        </div>
        {validated.length === 0 && <Empty icon="check">Rien à rembourser pour l'instant.</Empty>}
        <div className="space-y-5">
          {people.map((p, i) => {
            const rows = validated.filter((e) => e.user.id === p.id);
            return (
              <section key={p.id} className="card rise p-5 md:p-6" style={{ "--i": i + 1 } as React.CSSProperties}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={p.name} size={42} photo={photo(p.id)} />
                    <div className="min-w-0">
                      <div className="truncate text-[17px] font-bold">{p.name}</div>
                      <div className="text-[13px] text-muted">
                        {rows.length === 1 ? "1 note" : `${rows.length} notes`} · <b className="text-ink">{formatTotal(rows)}</b>
                      </div>
                    </div>
                  </div>
                  {rows.length > 1 && <PayButton ids={rows.map((e) => e.id)} label="Tout rembourser" confirm={`Marquer les ${rows.length} notes de ${p.name} comme remboursées ?`} className="btn-secondary btn-sm" />}
                </div>
                <ul className="mt-3 divide-y divide-line">
                  {rows.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                      <div className="min-w-0 flex-1 basis-full sm:basis-0">
                        <div className="text-[15px] font-semibold">
                          {formatAmount(e.amount, e.currency)} <span className="font-normal text-muted">· {e.category}</span>
                        </div>
                        <div className="text-[13px] text-muted">
                          {e.description} · dépense du {formatDate(e.date)}
                          {e.decidedBy ? ` · validée par ${e.decidedBy.name}` : " · sans validation (direction)"}
                        </div>
                      </div>
                      <Receipt id={e.id} />
                      <PayButton ids={[e.id]} label="Marquer remboursé" />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {paid.length > 0 && (
          <section className="card rise mt-8 p-5 md:p-6">
            <h2 className="h2 mb-2">Derniers remboursements</h2>
            <ul className="divide-y divide-line text-sm">
              {paid.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span>
                    <b>{e.user.name}</b> · {formatAmount(e.amount, e.currency)} · {e.category}
                    {e.paidAt && <span className="text-muted"> · remboursée le {formatDate(e.paidAt)}</span>}
                  </span>
                  <ActionButton action={unpayExpense.bind(null, e.id)} label="Annuler le remboursement" confirm="Remettre cette note « à rembourser » ?" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }

  /* ------------------------------------------------ Finance : toutes les notes de l'année */
  if (view === "toutes") {
    const all = await db.expense.findMany({
      where: {
        date: { gte: utc(year, 0, 1), lte: utc(year, 11, 31) },
        status: { not: "ANNULEE" },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 500,
      select: {
        ...FIELDS,
        user: { select: { name: true, team: { select: { name: true } } } },
      },
    });
    return (
      <>
        {header}
        <div className="mb-4 flex items-center gap-2 text-sm">
          <a href={`/frais?vue=toutes&annee=${year - 1}`} className="btn-secondary btn-sm">
            ‹ {year - 1}
          </a>
          <b className="px-2">{year}</b>
          {year < now.getUTCFullYear() && (
            <a href={`/frais?vue=toutes&annee=${year + 1}`} className="btn-secondary btn-sm">
              {year + 1} ›
            </a>
          )}
        </div>
        {all.length === 0 ? (
          <Empty icon="receipt">Aucune note de frais sur {year}.</Empty>
        ) : (
          <div className="card rise overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-b border-line">
                  {["Salarié", "Dépense du", "Catégorie", "Description", "Montant", "Statut", ""].map((h) => (
                    <th key={h} className={`th ${h === "Montant" ? "!text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {all.map((e) => (
                  <tr key={e.id}>
                    <td className="td">
                      <b>{e.user.name}</b>
                      <div className="text-[13px] text-muted">{e.user.team?.name}</div>
                    </td>
                    <td className="td whitespace-nowrap">{formatDate(e.date)}</td>
                    <td className="td">{e.category}</td>
                    <td className="td max-w-[260px] truncate">{e.description}</td>
                    <td className="td text-right font-semibold whitespace-nowrap">{formatAmount(e.amount, e.currency)}</td>
                    <td className="td">
                      <span className={EXPENSE_STATUS[e.status].badge}>{EXPENSE_STATUS[e.status].label}</span>
                    </td>
                    <td className="td text-right">
                      <Receipt id={e.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  /* ------------------------------------------------ Mes notes */
  const mine = await db.expense.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
    select: FIELDS,
  });
  const of = (status: string) => mine.filter((e) => e.status === status);
  const paidThisYear = of("REMBOURSEE").filter((e) => e.date.getUTCFullYear() === now.getUTCFullYear());
  const tiles = [
    {
      label: manager ? `En attente chez ${manager.name}` : "En attente de validation",
      rows: of("EN_ATTENTE"),
      tone: "text-amber-700",
    },
    {
      label: "Validé, en attente de remboursement",
      rows: of("VALIDEE"),
      tone: "text-brand",
    },
    {
      label: `Remboursé en ${now.getUTCFullYear()}`,
      rows: paidThisYear,
      tone: "text-emerald-700",
    },
  ];
  return (
    <>
      {header}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {tiles.map((t, i) => (
          <div key={t.label} className="card rise p-5" style={{ "--i": i } as React.CSSProperties}>
            <div className="text-sm text-muted">{t.label}</div>
            <div className="display mt-1 text-[26px] leading-tight text-ink">{formatTotal(t.rows)}</div>
            <div className="mt-1 text-[13px] text-muted">{t.rows.length === 1 ? "1 note" : `${t.rows.length} notes`}</div>
          </div>
        ))}
      </div>
      {mine.length === 0 ? (
        <Empty icon="receipt">Aucune note de frais pour l'instant. Prends ton ticket en photo et dépose-le ici.</Empty>
      ) : (
        <section className="card rise p-5 md:p-6" style={{ "--i": 3 } as React.CSSProperties}>
          <h2 className="h2 mb-1">Mes notes de frais</h2>
          <ul className="divide-y divide-line">
            {mine.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3.5">
                <div className="min-w-0 flex-1 basis-full sm:basis-0">
                  <div className="text-[15px] font-semibold">
                    {formatAmount(e.amount, e.currency)} <span className="font-normal text-muted">· {e.category}</span>
                  </div>
                  <div className="text-[13px] text-muted">
                    {e.description} · dépense du {formatDate(e.date)}
                    {e.status === "REMBOURSEE" && e.paidAt && ` · remboursée le ${formatDate(e.paidAt)}`}
                  </div>
                  {e.status === "REFUSEE" && e.decisionNote && <div className="mt-1 text-[13px] text-rose-700">« {e.decisionNote} »</div>}
                </div>
                <span className={EXPENSE_STATUS[e.status].badge}>{EXPENSE_STATUS[e.status].label}</span>
                <Receipt id={e.id} />
                {e.status === "EN_ATTENTE" && <ActionButton action={cancelExpense.bind(null, e.id)} label="Annuler" confirm="Annuler cette note de frais ?" />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
