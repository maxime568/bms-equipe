import { photoOf } from "@/lib/photos";
import { OrgTree, type OrgNode } from "@/components/OrgTree";
import { Avatar, PageHeader, Tabs } from "@/components/ui";
import { isHR, requireUser, visibleUserIds } from "@/lib/auth";
import { db } from "@/lib/db";
import { today as currentDay, cleanTitle, formatDate } from "@/lib/rules";

type Node = {
  id: string;
  name: string;
  jobTitle: string;
  managerId: string | null;
  startDate: Date | null;
  team: { name: string } | null;
  reports: Node[];
};

const TEAM_COLORS = [
  "#0fa89b",
  "#7c5cd6",
  "#ee4c74",
  "#ff9838",
  "#4a2260",
  "#2f80c2",
  "#c0447f",
  "#5b8c3a",
  "#b0702a",
  "#23142f",
];

export default async function OrgChartPage({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string }>;
}) {
  const user = await requireUser();
  const photo = await photoOf();
  const hr = isHR(user);
  const view = (await searchParams).vue === "arbre" ? "arbre" : "equipes";
  const now = currentDay();
  const [people, away] = await Promise.all([
    db.user.findMany({
      where: {
        active: true,
        OR: [{ endDate: null }, { endDate: { gte: now } }],
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        jobTitle: true,
        managerId: true,
        startDate: true,
        team: { select: { name: true } },
      },
    }),
    db.leaveRequest.findMany({
      where: {
        status: "APPROUVEE",
        startDate: { lte: now },
        endDate: { gte: now },
      },
      select: { userId: true, type: { select: { counter: true, name: true } } },
    }),
  ]);
  const status = new Map(
    away.map((a) => [
      a.userId,
      a.type.counter === "TELETRAVAIL" ? "remote" : "out",
    ]),
  );
  // Le motif précis (maladie, congé…) n'est montré qu'à ceux qui ont le droit de le voir ; les autres lisent « Absent·e ».
  const scope = await visibleUserIds(user);
  const reason = new Map(
    away.map((a) => [
      a.userId,
      a.type.counter === "TELETRAVAIL"
        ? "En télétravail aujourd'hui"
        : scope === "ALL" || scope.includes(a.userId)
          ? `${a.type.name} aujourd'hui`
          : "Absent·e aujourd'hui",
    ]),
  );
  const teamNames = [
    ...new Set(
      people.map((p) => p.team?.name).filter((n): n is string => Boolean(n)),
    ),
  ].sort();
  const colorOf = (team?: string | null) =>
    team
      ? TEAM_COLORS[teamNames.indexOf(team) % TEAM_COLORS.length]
      : "#b9afc4";

  const nodes = new Map<string, Node>(
    people.map((p) => [p.id, { ...p, reports: [] }]),
  );
  const roots: Node[] = [];
  for (const node of nodes.values()) {
    const boss = node.managerId ? nodes.get(node.managerId) : undefined;
    if (boss) boss.reports.push(node);
    else roots.push(node);
  }

  const toOrg = (n: Node): OrgNode => ({
    id: n.id,
    name: n.name,
    jobTitle: cleanTitle(n.jobTitle),
    color: colorOf(n.team?.name),
    photo: photo(n.id),
    state: (status.get(n.id) as "out" | "remote" | undefined) ?? null,
    reports: n.reports.map(toOrg),
  });
  const single = (n: Node) => (
    <div
      key={n.id}
      className="lift w-[172px] rounded-2xl border border-line bg-white px-3 py-3 text-center"
      style={{ borderTop: `4px solid ${colorOf(n.team?.name)}` }}
    >
      <div className="mx-auto mb-1.5 w-fit">
        <Avatar name={n.name} size={42} photo={photo(n.id)} />
      </div>
      <div className="truncate text-[13px] leading-tight font-bold">
        {n.name}
      </div>
      <div className="truncate text-[11px] text-muted">
        {cleanTitle(n.jobTitle) || "—"}
      </div>
    </div>
  );

  // Dans une équipe, le ou la responsable passe en premier : c'est la personne dont le manager est hors de l'équipe.
  const sameTeam = (a: Node, b?: Node) =>
    Boolean(b) && (a.team?.name ?? null) === (b!.team?.name ?? null);
  const depth = (n: Node): number => {
    let level = 0;
    for (
      let boss = n.managerId ? nodes.get(n.managerId) : undefined;
      boss && sameTeam(n, boss) && level < 20;
      boss = boss.managerId ? nodes.get(boss.managerId) : undefined
    )
      level++;
    return level;
  };
  const inTeam = (n: Node) => n.reports.filter((r) => sameTeam(n, r)).length;
  const leads = (n: Node) => depth(n) === 0 && inTeam(n) > 0;

  const alone = roots.filter((r) => r.reports.length === 0);
  return (
    <>
      <PageHeader
        title="Organigramme"
        subtitle={`${people.length} personnes, ${teamNames.length} équipes. ${view === "arbre" ? "Clique sur le « + » d'un manager pour déplier son équipe." : "Le ou la responsable de chaque équipe est en tête de liste."}`}
      />
      <Tabs
        current={view}
        tabs={[
          { key: "equipes", label: "Par équipe", href: "/organigramme" },
          {
            key: "arbre",
            label: "Organigramme complet",
            href: "/organigramme?vue=arbre",
          },
        ]}
      />
      <div
        className="rise mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        {teamNames.map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-full"
              style={{ background: colorOf(t) }}
            />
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
          <OrgTree
            roots={roots.filter((r) => r.reports.length > 0).map(toOrg)}
            me={user.id}
            linkBase={hr ? "/rh/salaries" : null}
          />
          {alone.length > 0 && (
            <section className="mt-6">
              <h2 className="h2 mb-1">Sans manager ni équipe</h2>
              <p className="mb-3 text-sm text-muted">
                Leurs demandes sont validées automatiquement.{" "}
                {hr
                  ? "Clique sur une fiche pour indiquer un manager."
                  : "La RH peut indiquer leur manager."}
              </p>
              <div className="flex flex-wrap gap-3">{alone.map(single)}</div>
            </section>
          )}
        </>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[...teamNames, null].map((team, i) => {
            const members = people
              .filter((p) => (p.team?.name ?? null) === team)
              .map((p) => nodes.get(p.id)!)
              .sort(
                (a, b) =>
                  depth(a) - depth(b) ||
                  inTeam(b) - inTeam(a) ||
                  a.name.localeCompare(b.name, "fr"),
              );
            if (!members.length) return null;
            return (
              <section
                key={team ?? "sans"}
                className="card rise overflow-hidden"
                style={{ "--i": i + 1 } as React.CSSProperties}
              >
                <div className="flex items-center gap-2.5 border-b border-line px-5 py-3" style={{ background: `${colorOf(team)}14` }}>
                  <span className="size-2.5 rounded-full" style={{ background: colorOf(team) }} />
                  <h2 className="h2 flex-1">{team ?? "Sans équipe"}</h2>
                  <span className="badge-gray">{members.length}</span>
                </div>
                <ul className="divide-y divide-line">
                  {members.map((m) => {
                    const boss = m.managerId ? nodes.get(m.managerId) : null;
                    return (
                      <li
                        key={m.id}
                        className="flex items-center gap-3 px-5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <span className="truncate">{m.name}</span>
                            {leads(m) && (
<span className="badge-blue shrink-0 !py-0 !text-[11px]">Responsable</span>
                            )}
                          </div>
                          <div className="truncate text-[12px] text-muted">
                            {cleanTitle(m.jobTitle) || "—"}
                          </div>
                        </div>
                        {/* Clin d'œil : la direction, sans manager, rend des comptes aux clients. */}
                        {!boss && team === "Direction" && (
                          <span className="shrink-0 text-right text-[12px] leading-tight text-muted">
                            Manager
                            <span className="block font-medium text-ink">Nos clients</span>
                          </span>
                        )}
                        {m.startDate && m.startDate > now && <span className="badge-blue shrink-0 !py-0 !text-[11px]">Arrive le {formatDate(m.startDate, false)}</span>}
                        {status.get(m.id) && (
                          <span className="group/dot relative flex shrink-0 items-center gap-1.5 text-[12px] text-muted">
                            <span className={`size-2.5 rounded-full ${status.get(m.id) === "out" ? "bg-gray-400" : "bg-[#7c5cd6]"}`} />
                            {status.get(m.id) === "out" ? "Absent·e" : "Télétravail"}
                            <span role="tooltip" className="pointer-events-none absolute right-0 bottom-full z-20 mb-1.5 hidden w-max rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white shadow-xl group-hover/dot:block">
                              {reason.get(m.id)}
                            </span>
                          </span>
                        )}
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
