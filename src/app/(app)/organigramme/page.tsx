import { OrgTree, type OrgNode } from "@/components/OrgTree";
import { Avatar, PageHeader, Tabs } from "@/components/ui";
import { isHR, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { today as currentDay } from "@/lib/rules";

type Node = { id: string; name: string; jobTitle: string; managerId: string | null; team: { name: string } | null; reports: Node[] };

const TEAM_COLORS = ["#0fa89b", "#7c5cd6", "#ee4c74", "#ff9838", "#4a2260", "#2f80c2", "#c0447f", "#5b8c3a", "#b0702a", "#23142f"];

export default async function OrgChartPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const user = await requireUser();
  const hr = isHR(user);
  const view = (await searchParams).vue === "equipes" ? "equipes" : "arbre";
  const now = currentDay();
  const [people, away] = await Promise.all([
    db.user.findMany({ where: { active: true, OR: [{ endDate: null }, { endDate: { gte: now } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, jobTitle: true, managerId: true, team: { select: { name: true } } } }),
    db.leaveRequest.findMany({ where: { status: "APPROUVEE", startDate: { lte: now }, endDate: { gte: now } }, select: { userId: true, type: { select: { counter: true } } } }),
  ]);
  const status = new Map(away.map((a) => [a.userId, a.type.counter === "TELETRAVAIL" ? "remote" : "out"]));
  const teamNames = [...new Set(people.map((p) => p.team?.name).filter((n): n is string => Boolean(n)))].sort();
  const colorOf = (team?: string | null) => (team ? TEAM_COLORS[teamNames.indexOf(team) % TEAM_COLORS.length] : "#b9afc4");

  const nodes = new Map<string, Node>(people.map((p) => [p.id, { ...p, reports: [] }]));
  const roots: Node[] = [];
  for (const node of nodes.values()) {
    const boss = node.managerId ? nodes.get(node.managerId) : undefined;
    if (boss) boss.reports.push(node);
    else roots.push(node);
  }

  const toOrg = (n: Node): OrgNode => ({ id: n.id, name: n.name, jobTitle: n.jobTitle, color: colorOf(n.team?.name), state: (status.get(n.id) as "out" | "remote" | undefined) ?? null, reports: n.reports.map(toOrg) });
  const single = (n: Node) => (
    <div key={n.id} className="lift w-[172px] rounded-2xl border border-line bg-white px-3 py-3 text-center" style={{ borderTop: `4px solid ${colorOf(n.team?.name)}` }}>
      <div className="mx-auto mb-1.5 w-fit">
        <Avatar name={n.name} size={42} />
      </div>
      <div className="truncate text-[13px] leading-tight font-bold">{n.name}</div>
      <div className="truncate text-[11px] text-muted">{n.jobTitle || "—"}</div>
    </div>
  );

  const alone = roots.filter((r) => r.reports.length === 0);
  return (
    <>
      <PageHeader title="Organigramme" subtitle={`${people.length} personnes, ${teamNames.length} équipes. Clique sur le « + » d'un manager pour déplier son équipe.`} />
      <Tabs
        current={view}
        tabs={[
          { key: "arbre", label: "Qui rend compte à qui", href: "/organigramme" },
          { key: "equipes", label: "Par équipe", href: "/organigramme?vue=equipes" },
        ]}
      />
      <div className="rise mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted" style={{ "--i": 1 } as React.CSSProperties}>
        {teamNames.map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: colorOf(t) }} />
            {t}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-gray-400" />
          Absent·e aujourd'hui
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#7c5cd6]" />
          En télétravail
        </span>
      </div>

      {view === "arbre" ? (
        <>
          <OrgTree roots={roots.filter((r) => r.reports.length > 0).map(toOrg)} me={user.id} linkBase={hr ? "/rh/salaries" : null} />
          {alone.length > 0 && (
            <section className="mt-6">
              <h2 className="h2 mb-1">Sans manager ni équipe</h2>
              <p className="mb-3 text-sm text-muted">Leurs demandes sont validées automatiquement. {hr ? "Clique sur une fiche pour indiquer un manager." : "La RH peut indiquer leur manager."}</p>
              <div className="flex flex-wrap gap-3">{alone.map(single)}</div>
            </section>
          )}
        </>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[...teamNames, null].map((team, i) => {
            const members = people.filter((p) => (p.team?.name ?? null) === team);
            if (!members.length) return null;
            return (
              <section key={team ?? "sans"} className="card rise overflow-hidden" style={{ "--i": i + 1 } as React.CSSProperties}>
                <div className="flex items-center justify-between px-5 py-3 text-white" style={{ background: colorOf(team) }}>
                  <h2 className="text-xl">{team ?? "Sans équipe"}</h2>
                  <span className="text-sm font-semibold opacity-90">{members.length}</span>
                </div>
                <ul className="divide-y divide-line">
                  {members.map((m) => {
                    const boss = m.managerId ? nodes.get(m.managerId) : null;
                    return (
                      <li key={m.id} className="flex items-center gap-3 px-5 py-2.5">
                        <Avatar name={m.name} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{m.name}</div>
                          <div className="truncate text-[12px] text-muted">
                            {m.jobTitle || "—"}
                            {boss ? ` · rend compte à ${boss.name}` : ""}
                          </div>
                        </div>
                        {status.get(m.id) && <span className={`size-2.5 rounded-full ${status.get(m.id) === "out" ? "bg-gray-400" : "bg-[#7c5cd6]"}`} />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
