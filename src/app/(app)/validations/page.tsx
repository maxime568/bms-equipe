import { photoOf } from "@/lib/photos";
import { DecisionButtons } from "@/components/ApprovalCard";
import { Avatar, Empty, PageHeader, StatusBadge, TypeChip, fr } from "@/components/ui";
import { isHR, requireUser, teamOf } from "@/lib/auth";
import { summaries } from "@/lib/balances";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/expenses";
import { formatDate, formatRange } from "@/lib/rules";
import { loadContext } from "@/lib/settings";

export default async function ValidationsPage() {
  const photo = await photoOf();
  const user = await requireUser();
  const hr = isHR(user);
  const team = await teamOf(user.id);
  // La RH voit toutes les demandes en attente, en secours ; un manager voit celles de son équipe et celles qu'on lui a confiées.
  const scope = hr ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] };
  const [requests, credits, recent, ctx] = await Promise.all([
    db.leaveRequest.findMany({
      where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope },
      include: {
        type: true,
        user: true,
        approver: { select: { id: true, name: true } },
      },
      orderBy: { startDate: "asc" },
    }),
    db.credit.findMany({
      where: { status: "EN_ATTENTE", userId: { not: user.id }, ...scope },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    }),
    db.leaveRequest.findMany({
      where: { decidedById: user.id, status: { in: ["APPROUVEE", "REFUSEE"] } },
      include: { type: true, user: { select: { name: true } } },
      orderBy: { decidedAt: "desc" },
      take: 8,
    }),
    loadContext(),
  ]);

  // Notes de frais : le manager (ou un manager au-dessus) valide ; un administrateur peut le faire en secours. Pas la RH.
  const expenses = await db.expense.findMany({
    where: {
      status: "EN_ATTENTE",
      userId: { not: user.id },
      ...(user.role === "ADMIN" ? {} : { OR: [{ approverId: user.id }, { userId: { in: team } }] }),
    },
    select: {
      id: true,
      userId: true,
      date: true,
      amount: true,
      currency: true,
      category: true,
      description: true,
      createdAt: true,
      approverId: true,
      user: { select: { name: true, jobTitle: true } },
      approver: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // Pour chaque demande : le solde du demandeur et les collègues de la même équipe absents sur la période.
  const people = [...new Map(requests.map((r) => [r.userId, r.user])).values()];
  const cards = await Promise.all(
    requests.map(async (r) => {
      const peers = r.user.managerId
        ? await db.user.findMany({
            where: {
              active: true,
              managerId: r.user.managerId,
              id: { not: r.userId },
            },
            select: { id: true, name: true },
          })
        : [];
      const away = peers.length
        ? await db.leaveRequest.findMany({
            where: {
              userId: { in: peers.map((p) => p.id) },
              status: { in: ["APPROUVEE", "EN_ATTENTE"] },
              startDate: { lte: r.endDate },
              endDate: { gte: r.startDate },
              type: { counter: { not: "TELETRAVAIL" } },
            },
            select: { userId: true, status: true },
          })
        : [];
      const names = peers.filter((p) => away.some((a) => a.userId === p.id)).map((p) => p.name);
      const balance = (await summaries(people, r.startDate.getUTCFullYear(), ctx.rules)).get(r.userId)!;
      return { r, names, balance };
    }),
  );
  const mine = cards.filter((c) => c.r.approverId === user.id || team.includes(c.r.userId));
  const others = cards.filter((c) => !mine.includes(c));

  const renderCard = ({ r, names, balance }: (typeof cards)[number], i: number) => {
    const left = r.type.counter === "CONGES" ? balance.leave.available : r.type.counter === "TELETRAVAIL" ? balance.remote.left : null;
    return (
      <article key={r.id} className="card lift rise overflow-hidden" style={{ "--i": i + 1 } as React.CSSProperties}>
        <div className="h-1.5" style={{ background: r.type.color }} />
        <div className="p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={r.user.name} size={46} photo={photo(r.userId)} />
              <div className="min-w-0">
                <div className="truncate text-[17px] font-bold">{r.user.name}</div>
                <div className="text-[13px] text-muted">
                  {r.user.jobTitle || "BMS"} · demandé le {formatDate(r.createdAt, false)}
                </div>
              </div>
            </div>
            <TypeChip name={r.type.name} color={r.type.color} />
          </div>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3">
            <div className="text-[17px] leading-snug font-semibold tracking-tight first-letter:uppercase">{formatRange(r.startDate, r.endDate, r.part)}</div>
            <div className="text-sm font-semibold text-muted">
              {fr(Number(r.days))} {Number(r.days) >= 2 ? "jours" : "jour"}
            </div>
          </div>
          {r.comment && <p className="mt-3 rounded-2xl bg-page px-4 py-2.5 text-sm text-ink">« {r.comment} »</p>}
          <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
            {left !== null && !balance.unlimited && <span className={`rounded-full px-3 py-1 font-semibold ${left < 0 ? "bg-rose-100 text-rose-800" : "bg-brand-soft text-ink"}`}>{left < 0 ? `Solde insuffisant : ${fr(left)} j après cette demande` : `Solde après cette demande : ${fr(left)} j`}</span>}
            {names.length > 0 ? (
              <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900">
                {names.length === 1 ? "1 autre personne de l'équipe absente" : `${names.length} autres personnes de l'équipe absentes`} : {names.join(", ")}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">Personne d'autre de l'équipe n'est absent</span>
            )}
            {r.approverId !== user.id && r.approver && <span className="rounded-full bg-gray-100 px-3 py-1 text-muted">Confiée à {r.approver.name}</span>}
          </div>
          <div className="mt-5 flex justify-end">
            <DecisionButtons id={r.id} kind="request" />
          </div>
        </div>
      </article>
    );
  };

  const total = requests.length + credits.length + expenses.length;
  return (
    <>
      <PageHeader title="À valider" subtitle={total === 0 ? "Tout est à jour." : total === 1 ? "1 demande attend ta réponse." : `${total} demandes attendent une réponse.`} />
      {total === 0 && <Empty icon="check">Aucune demande en attente.</Empty>}
      <div className="grid gap-5 lg:grid-cols-2">{mine.map(renderCard)}</div>

      {credits.length > 0 && (
        <section className="mt-8">
          <h2 className="h2 mb-3">Jours fériés travaillés</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {credits.map((c, i) => (
              <article key={c.id} className="card rise flex flex-wrap items-center justify-between gap-3 p-5" style={{ "--i": i + 1 } as React.CSSProperties}>
                <div className="flex items-center gap-3">
                  <Avatar name={c.user.name} photo={photo(c.userId)} />
                  <div>
                    <div className="font-bold">{c.user.name}</div>
                    <div className="text-[13px] text-muted">
                      {c.reason}
                      {c.workedDate && ` · ${formatDate(c.workedDate)}`} · <b className="text-ink">+{fr(Number(c.days))} j de congé</b>
                    </div>
                  </div>
                </div>
                <DecisionButtons id={c.id} kind="credit" />
              </article>
            ))}
          </div>
        </section>
      )}

      {expenses.length > 0 && (
        <section className="mt-8">
          <h2 className="h2 mb-1">Notes de frais</h2>
          <p className="mb-3 text-sm text-muted">Ouvre le justificatif, puis valide. La note part ensuite à la Finance pour remboursement.</p>
          <div className="grid gap-5 lg:grid-cols-2">
            {expenses.map((e, i) => (
              <article key={e.id} className="card lift rise overflow-hidden" style={{ "--i": i + 1 } as React.CSSProperties}>
                <div className="h-1.5 bg-accent" />
                <div className="p-5 md:p-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={e.user.name} size={46} photo={photo(e.userId)} />
                    <div className="min-w-0">
                      <div className="truncate text-[17px] font-bold">{e.user.name}</div>
                      <div className="text-[13px] text-muted">
                        {e.user.jobTitle || "BMS"} · déposée le {formatDate(e.createdAt, false)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-baseline gap-x-3">
                    <div className="display text-[26px] leading-tight">{formatAmount(e.amount, e.currency)}</div>
                    <div className="text-sm font-semibold text-muted">
                      {e.category} · dépense du {formatDate(e.date)}
                    </div>
                  </div>
                  <p className="mt-3 rounded-2xl bg-page px-4 py-2.5 text-sm text-ink">« {e.description} »</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
                    <a href={`/api/frais/${e.id}`} target="_blank" rel="noreferrer" className="rounded-full bg-brand-soft px-3 py-1 font-semibold text-brand hover:underline">
                      Voir le justificatif
                    </a>
                    {e.approverId !== user.id && e.approver && <span className="rounded-full bg-gray-100 px-3 py-1 text-muted">Chez {e.approver.name}</span>}
                  </div>
                  <div className="mt-5 flex justify-end">
                    <DecisionButtons id={e.id} kind="expense" />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {others.length > 0 && (
        <section className="mt-10">
          <h2 className="h2 mb-1">En attente chez d'autres managers</h2>
          <p className="mb-3 text-sm text-muted">Visible par la RH. Tu peux répondre à leur place si le manager est injoignable.</p>
          <div className="grid gap-5 lg:grid-cols-2">{others.map(renderCard)}</div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="card rise mt-10 p-5 md:p-6">
          <h2 className="h2 mb-2">Tes dernières réponses</h2>
          <ul className="divide-y divide-line text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <b>{r.user.name}</b> · {r.type.name}, {formatRange(r.startDate, r.endDate, r.part)}
                </span>
                <StatusBadge status={r.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
