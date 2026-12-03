"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Avatar } from "./ui";

export type OrgNode = { id: string; name: string; jobTitle: string; color: string; photo?: string | null; state: "out" | "remote" | null; reports: OrgNode[] };

const count = (n: OrgNode): number => n.reports.reduce((s, r) => s + count(r), n.reports.length);

function pathTo(nodes: OrgNode[], id: string, trail: string[] = []): string[] | null {
  for (const n of nodes) {
    if (n.id === id) return trail;
    const found = pathTo(n.reports, id, [...trail, n.id]);
    if (found) return found;
  }
  return null;
}
const flatten = (nodes: OrgNode[]): OrgNode[] => nodes.flatMap((n) => [n, ...flatten(n.reports)]);

/**
 * Organigramme interactif : chaque manager porte un bouton « + » qui déplie son équipe,
 * on cherche quelqu'un par son nom, on zoome, et on déplace la vue en la faisant glisser.
 */
export function OrgTree({ roots, me, linkBase }: { roots: OrgNode[]; me: string; linkBase: string | null }) {
  const all = useMemo(() => flatten(roots), [roots]);
  const initial = useMemo(() => new Set([...roots.map((r) => r.id), ...(pathTo(roots, me) ?? [])]), [roots, me]);
  const [open, setOpen] = useState<Set<string>>(initial);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const reveal = (id: string) => {
    setOpen((prev) => new Set([...prev, ...(pathTo(roots, id) ?? [])]));
    setFound(id);
    window.setTimeout(() => document.getElementById(`org-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }), 80);
  };
  const matches = query.trim().length >= 2 ? all.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6) : [];

  const card = (n: OrgNode) => {
    const total = count(n);
    const isOpen = open.has(n.id);
    const body = (
      <div id={`org-${n.id}`} className={`lift relative w-[172px] rounded-2xl border bg-white px-3 pt-3 text-center transition-shadow ${n.reports.length ? "pb-5" : "pb-3"} ${n.id === found ? "border-accent ring-4 ring-accent/40" : n.id === me ? "border-ink shadow-md" : "border-line"}`} style={{ borderTop: `4px solid ${n.color}` }}>
        <div className="relative mx-auto mb-1.5 w-fit">
          <Avatar name={n.name} size={42} photo={n.photo} />
          {n.state && <span className={`absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-white ${n.state === "out" ? "bg-gray-400" : "bg-[#7c5cd6]"}`} title={n.state === "out" ? "Absent·e aujourd'hui" : "En télétravail aujourd'hui"} />}
        </div>
        <div className="truncate text-[13px] leading-tight font-bold" title={n.name}>{n.name}</div>
        <div className="line-clamp-2 text-[11px] leading-tight text-muted" title={n.jobTitle}>{n.jobTitle || "—"}</div>
        {n.id === me && <div className="mt-1 inline-block rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">Toi</div>}
      </div>
    );
    return (
      <div className="relative">
        {linkBase ? (
          <Link href={`${linkBase}/${n.id}`} draggable={false} className="block">
            {body}
          </Link>
        ) : (
          body
        )}
        {n.reports.length > 0 && (
          <button
            type="button"
            onClick={() => toggle(n.id)}
            aria-expanded={isOpen}
            aria-label={isOpen ? `Replier l'équipe de ${n.name}` : `Déplier l'équipe de ${n.name} (${total} personnes)`}
            className={`absolute -bottom-3.5 left-1/2 z-10 flex h-7 min-w-7 -translate-x-1/2 items-center justify-center gap-0.5 rounded-full border-2 border-white px-1.5 text-[12px] font-bold shadow-md transition-all duration-200 hover:scale-110 ${isOpen ? "bg-ink text-white" : "bg-accent text-ink"}`}
          >
            {isOpen ? "−" : `+${total}`}
          </button>
        )}
      </div>
    );
  };

  const branch = (n: OrgNode): React.ReactNode => {
    const leaves = n.reports.filter((r) => r.reports.length === 0);
    const managers = n.reports.filter((r) => r.reports.length > 0);
    return (
      <li key={n.id}>
        {card(n)}
        {open.has(n.id) && n.reports.length > 0 && (
          <ul className="rise">
            {managers.map((r) => branch(r))}
            {/* Les personnes sans équipe sont empilées par colonnes de quatre, pour que l'arbre reste étroit. */}
            {Array.from({ length: Math.ceil(leaves.length / 4) }, (_, i) => (
              <li key={`leaves-${i}`}>
                {/* Un trait vertical passe derrière la pile : on voit que chaque carte est rattachée au même manager. */}
                <div className="relative flex flex-col gap-3.5 before:absolute before:inset-y-0 before:left-1/2 before:-ml-px before:border-l-2 before:border-line">{leaves.slice(i * 4, i * 4 + 4).map((r) => <div key={r.id}>{card(r)}</div>)}</div>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="card rise overflow-hidden" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <div className="relative min-w-[220px] flex-1">
          <input className="input !rounded-full !py-2 pl-9" placeholder="Chercher quelqu'un…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Chercher une personne dans l'organigramme" />
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" aria-hidden="true">
            ⌕
          </span>
          {matches.length > 0 && (
            <ul className="fade absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
              {matches.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-page"
                    onClick={() => {
                      reveal(m.id);
                      setQuery("");
                    }}
                  >
                    <Avatar name={m.name} size={26} photo={m.photo} />
                    <span className="min-w-0">
                      <b className="block truncate">{m.name}</b>
                      <span className="block truncate text-[12px] text-muted">{m.jobTitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => reveal(me)}>
          Me trouver
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(new Set(all.filter((n) => n.reports.length).map((n) => n.id)))}>
          Tout déplier
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(new Set(roots.map((r) => r.id)))}>
          Tout replier
        </button>
        <div className="flex items-center rounded-full border border-line bg-white text-sm font-bold">
          <button type="button" className="px-3 py-1.5 hover:text-brand" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))} aria-label="Dézoomer">
            −
          </button>
          <span className="w-11 text-center text-[12px] font-semibold text-muted">{Math.round(zoom * 100)} %</span>
          <button type="button" className="px-3 py-1.5 hover:text-brand" onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(1)))} aria-label="Zoomer">
            +
          </button>
        </div>
      </div>
      <div
        ref={box}
        className="max-h-[72vh] cursor-grab overflow-auto bg-[radial-gradient(circle,#dcd3e6_1px,transparent_1px)] [background-size:22px_22px] p-8 active:cursor-grabbing"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          drag.current = { x: e.clientX, y: e.clientY, left: box.current!.scrollLeft, top: box.current!.scrollTop };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !box.current) return;
          box.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
          box.current.scrollTop = drag.current.top - (e.clientY - drag.current.y);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
      >
        <div className="tree mx-auto w-max pb-6" style={{ zoom }}>
          <ul className="!gap-10">{roots.map((r) => branch(r))}</ul>
        </div>
      </div>
    </div>
  );
}
