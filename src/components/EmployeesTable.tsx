"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatDate, parseYmd } from "@/lib/rules";
import { Avatar } from "./ui";

export type EmployeeRow = {
  id: string;
  name: string;
  jobTitle: string;
  team: string;
  manager: string;
  start: string;
  end: string;
  months: number;
  status: "actif" | "avenir" | "parti";
  role: string;
  policy: string;
  contract: boolean;
  profile: number;
  profileMissing: string[];
  photo?: string | null;
};
type SortKey = "name" | "jobTitle" | "team" | "manager" | "start" | "profile";

/** Ce qu'il reste à renseigner sur une fiche (hors personnes parties). */
const missing = (r: EmployeeRow) =>
  r.status === "parti"
    ? []
    : ([
        !r.team && "équipe",
        !r.manager && r.policy !== "DIRECTION" && "manager",
        !r.jobTitle && "poste",
        !r.start && "date d'arrivée",
      ].filter(Boolean) as string[]);
const ago = (months: number) =>
  months < 0
    ? ""
    : months < 1
      ? "ce mois-ci"
      : months < 12
        ? `${months} mois`
        : `${Math.floor(months / 12)} an${months >= 24 ? "s" : ""}${months % 12 ? ` ${months % 12} mois` : ""}`;

/** Tous les salariés dans un tableau : recherche, filtres par équipe et par statut, tri sur chaque colonne. */
export function EmployeesTable({
  rows,
  teams,
  today,
}: {
  rows: EmployeeRow[];
  teams: string[];
  today: string;
}) {
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("");
  const [status, setStatus] = useState<"actif" | "avenir" | "parti" | "tous">(
    "actif",
  );
  const [incomplete, setIncomplete] = useState(false);
  const toFill = useMemo(
    () => rows.filter((r) => missing(r).length > 0).length,
    [rows],
  );
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "name",
    dir: 1,
  });

  const counts = useMemo(
    () => ({
      actif: rows.filter((r) => r.status === "actif").length,
      avenir: rows.filter((r) => r.status === "avenir").length,
      parti: rows.filter((r) => r.status === "parti").length,
    }),
    [rows],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter(
        (r) =>
          (incomplete
            ? missing(r).length > 0
            : status === "tous" || r.status === status) &&
          (!team || r.team === team) &&
          (!q ||
            `${r.name} ${r.jobTitle} ${r.team} ${r.manager}`
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => {
        if (sort.key === "profile") return (a.profile - b.profile) * sort.dir || a.name.localeCompare(b.name, "fr");
        const va = a[sort.key] || "￿";
        const vb = b[sort.key] || "￿";
        return (
          va.localeCompare(vb, "fr") * sort.dir ||
          a.name.localeCompare(b.name, "fr")
        );
      });
  }, [rows, query, team, status, incomplete, sort]);

  const head = (key: SortKey, label: string, className = "") => (
    <th className={`th ${className}`}>
      <button
        type="button"
        className={`flex items-center gap-1 uppercase ${sort.key === key ? "text-brand" : "hover:text-ink"}`}
        onClick={() =>
          setSort((s) => ({
            key,
            dir:
              s.key === key ? (s.dir === 1 ? -1 : 1) : key === "start" ? -1 : 1,
          }))
        }
      >
        {label}
        <span className="text-[10px]">
          {sort.key === key ? (sort.dir === 1 ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );

  return (
    <section
      className="card rise overflow-hidden"
      style={{ "--i": 3 } as React.CSSProperties}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <input
          className="input !w-auto min-w-[220px] flex-1 !rounded-full !py-2"
          placeholder="Chercher un nom, un poste, une équipe…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Chercher un salarié"
        />
        <select
          className="input !w-auto !rounded-full !py-2"
          value={team}
          onChange={(e) => setTeam(e.target.value)}
          aria-label="Filtrer par équipe"
        >
          <option value="">Toutes les équipes</option>
          {teams.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="flex rounded-full bg-brand-soft p-1 text-[13px] font-semibold">
          {(
            [
              ["actif", `En poste · ${counts.actif}`],
              ["avenir", `À venir · ${counts.avenir}`],
              ["parti", `Partis · ${counts.parti}`],
              ["tous", "Tous"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setStatus(key);
                setIncomplete(false);
              }}
              className={`rounded-full px-3 py-1.5 transition-all ${!incomplete && status === key ? "bg-white text-ink shadow-sm" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {toFill > 0 && (
          <button
            type="button"
            aria-pressed={incomplete}
            onClick={() => setIncomplete((v) => !v)}
            className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-all ${incomplete ? "border-accent bg-accent text-ink" : "border-accent/60 bg-accent/10 text-ink hover:bg-accent/25"}`}
          >
            Fiches à compléter · {toFill}
          </button>
        )}
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => setSort({ key: "start", dir: -1 })}
        >
          Derniers arrivés d'abord
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-line bg-page">
            <tr>
              {head("name", "Collaborateur", "pl-5")}
              {head("jobTitle", "Poste")}
              {head("team", "Équipe")}
              {head("manager", "Manager")}
              {head("start", "Arrivée")}
              {head("profile", "Profil")}
              <th className="th pr-5">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => (
              <tr
                key={r.id}
                className={`transition-colors hover:bg-brand-soft/50 ${r.status === "parti" ? "text-muted" : ""}`}
              >
                <td className="td pl-5">
                  <Link
                    href={`/rh/salaries/${r.id}`}
                    className="flex items-center gap-2.5 font-semibold whitespace-nowrap hover:text-brand"
                  >
                    <Avatar name={r.name} size={30} photo={r.photo} />
                    {r.name}
                    {r.role !== "SALARIE" && (
                      <span className="badge-blue">
                        {r.role === "ADMIN" ? "Admin" : "RH"}
                      </span>
                    )}
                  </Link>
                </td>
                <td className="td max-w-[280px] truncate" title={r.jobTitle}>
                  {r.jobTitle ||
                    (r.status === "parti" ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span className="badge-amber">À renseigner</span>
                    ))}
                </td>
                <td className="td whitespace-nowrap">
                  {r.team ||
                    (r.status === "parti" ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span className="badge-amber">À renseigner</span>
                    ))}
                </td>
                <td className="td max-w-[190px] truncate" title={r.manager}>
                  {r.manager ||
                    (r.status === "parti" || r.policy === "DIRECTION" ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span className="badge-amber">À renseigner</span>
                    ))}
                </td>
                <td className="td whitespace-nowrap">
                  {r.start ? (
                    <>
                      <span
                        title={
                          r.status === "avenir"
                            ? "arrive bientôt"
                            : r.status === "parti"
                              ? `resté·e ${ago(r.months)}`
                              : r.start.slice(0, 7) === today.slice(0, 7)
                                ? "ce mois-ci"
                                : `il y a ${ago(r.months)}`
                        }
                      >
                        {formatDate(parseYmd(r.start)!)}
                      </span>
                    </>
                  ) : (
                    <span className="badge-amber">À renseigner</span>
                  )}
                </td>
                <td className="td whitespace-nowrap">
                  {r.status === "parti" ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <span className="flex items-center gap-2" title={r.profileMissing.length ? `Il manque : ${r.profileMissing.join(", ")}` : "Profil complet"}>
                      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-line">
                        <span className={`block h-full rounded-full ${r.profile === 100 ? "bg-emerald-500" : r.profile >= 50 ? "bg-amber-400" : "bg-rose-400"}`} style={{ width: `${r.profile}%` }} />
                      </span>
                      <span className="text-[12.5px] tabular-nums">{r.profile} %</span>
                    </span>
                  )}
                </td>
                <td className="td pr-5">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    {r.status === "actif" && (
                      <span className="badge-green">● En cours</span>
                    )}
                    {r.status === "avenir" && (
                      <span className="badge-blue">Arrive</span>
                    )}
                    {r.status === "parti" && (
                      <span className="badge-gray">
                        Parti·e
                        {r.end ? ` le ${formatDate(parseYmd(r.end)!)}` : ""}
                      </span>
                    )}
                    {r.status === "actif" && r.end && (
                      <span className="badge-amber">
                        Fin le {formatDate(parseYmd(r.end)!)}
                      </span>
                    )}
                    {r.policy === "STAGIAIRE" && (
                      <span className="badge-gray">Stagiaire</span>
                    )}
                    {r.status !== "parti" &&
                      !r.contract &&
                      r.policy !== "DIRECTION" && (
                        <span
                          className="text-[12px] text-muted"
                          title="Aucun contrat rangé dans ses documents"
                        >
                          Sans contrat
                        </span>
                      )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="p-8 text-center text-sm text-muted">
            Personne ne correspond à cette recherche.
          </p>
        )}
      </div>
      <p className="border-t border-line px-5 py-2.5 text-[13px] text-muted">
        {shown.length} personne{shown.length > 1 ? "s" : ""} affichée
        {shown.length > 1 ? "s" : ""}
      </p>
    </section>
  );
}
