import Link from "next/link";
import type { RequestStatus } from "@prisma/client";

export function PageHeader({ eyebrow, title, subtitle, children }: { eyebrow?: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rise mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-[13px] font-semibold text-muted">{eyebrow}</div>}
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="mt-2 text-[15px] text-muted">{subtitle}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const TONES = ["#4a2260", "#0fa89b", "#ee4c74", "#ff9838", "#7c5cd6", "#23142f"];

/** Pastille aux initiales, de couleur stable pour une même personne. */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const tone = TONES[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length];
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ width: size, height: size, background: tone, fontSize: size * 0.38 }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function TypeChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: `${color}1f`, color: "var(--color-ink)" }}>
      <span className="size-2 rounded-full" style={{ background: color }} />
      {name}
    </span>
  );
}

export function StatusBadge({ status }: { status: RequestStatus }) {
  if (status === "APPROUVEE") return <span className="badge-green">Validé</span>;
  if (status === "EN_ATTENTE") return <span className="badge-amber">En attente</span>;
  if (status === "REFUSEE") return <span className="badge-red">Refusé</span>;
  return <span className="badge-gray">Annulé</span>;
}

export function Tabs({ tabs, current }: { tabs: { href: string; label: string; key: string; count?: number }[]; current: string }) {
  return (
    <div className="rise mb-6 flex gap-1 overflow-x-auto border-b border-line" style={{ "--i": 1 } as React.CSSProperties}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} scroll={false} className={`-mb-px flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${t.key === current ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"}`}>
          {t.label}
          {t.count ? <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-ink">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

export function Empty({ children, emoji = "🌴" }: { children: React.ReactNode; emoji?: string }) {
  return (
    <div className="card rise p-10 text-center text-sm text-muted">
      <div className="mb-2 text-3xl" aria-hidden="true">
        {emoji}
      </div>
      {children}
    </div>
  );
}

/** Nombre de jours, à la française : 1,5. */
export const fr = (n: number) => (Math.round(n * 2) / 2 || 0).toLocaleString("fr-FR");
