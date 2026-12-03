import Link from "next/link";
import type { RequestStatus } from "@prisma/client";

export function PageHeader({ eyebrow, title, subtitle, children }: { eyebrow?: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rise mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="mt-1.5 text-sm text-muted">{subtitle}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

// Teintes douces : le fond est clair, les initiales portent la couleur. Moins criard qu'un aplat.
const TONES = ["#4a2260", "#0b7d73", "#b8324f", "#a85a0b", "#5b3fc4", "#2d5fa8"];

/** Pastille aux initiales, de couleur stable pour une même personne. */
export function Avatar({ name, size = 36, photo }: { name: string; size?: number; photo?: string | null }) {
  // Portrait cadré sur le haut de l'image : le visage, avec le fond coloré du site derrière.
  // eslint-disable-next-line @next/next/no-img-element
  if (photo) return <img src={photo} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 rounded-full bg-page object-cover object-top ring-1 ring-black/5" style={{ width: size, height: size }} />;
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const tone = TONES[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length];
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        background: `${tone}1c`,
        color: tone,
        boxShadow: `inset 0 0 0 1px ${tone}26`,
        fontSize: size * 0.38,
        letterSpacing: "-0.01em",
      }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function TypeChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-medium" style={{ background: `${color}17`, color: "var(--color-ink)" }}>
      <span className="size-1.5 rounded-full" style={{ background: color }} />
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
    <div className="rise mb-6 flex gap-5 overflow-x-auto border-b border-line" style={{ "--i": 1 } as React.CSSProperties}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} scroll={false} className={`-mb-px flex items-center gap-2 border-b-2 px-0.5 pt-1 pb-2.5 text-[13.5px] font-medium whitespace-nowrap transition-colors ${t.key === current ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
          {t.label}
          {t.count ? <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

const GLYPHS = {
  cake: "M4 20h16M5 20v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 15c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0M12 11V8m0-3.2c.6.8.9 1.3.9 1.8a.9.9 0 0 1-1.8 0c0-.5.3-1 .9-1.8z",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  file: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm7 0v5h5",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 9v4m0 3.5v.5M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z",
  clip: "M20 11.5 12.5 19a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7L10.2 16.7a1.7 1.7 0 0 1-2.4-2.4L14.5 7.6",
  inbox: "M3 13h5l1.5 3h5L16 13h5M5.5 5h13L21 13v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z",
  plus: "M12 5v14M5 12h14",
};

/** Petite icône au trait, à la place des émojis : même graisse partout, même couleur que le texte. */
export function Glyph({ name, size = 16, className = "" }: { name: keyof typeof GLYPHS; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

export function Empty({ children, icon = "inbox" }: { children: React.ReactNode; icon?: keyof typeof GLYPHS }) {
  return (
    <div className="rise flex flex-col items-center rounded-3xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">
      <span className="mb-3 flex size-9 items-center justify-center rounded-xl border border-line bg-white text-muted">
        <Glyph name={icon} size={18} />
      </span>
      {children}
    </div>
  );
}

/** Nombre de jours, à la française : 1,5. */
export const fr = (n: number) => (Math.round(n * 2) / 2 || 0).toLocaleString("fr-FR");

export type Mood = "matin" | "jour" | "soir" | "fete" | "depart";

/** Décor du bandeau d'accueil : le soleil suit l'heure (il se lève, il est haut, il se couche), avec une variante anniversaire et une variante veille de congés. Purement décoratif. */
export function BannerArt({ mood = "jour" }: { mood?: Mood }) {
  const sun = mood === "matin" ? { cy: 172, r: 46, fill: "#ffb86b" } : mood === "soir" ? { cy: 182, r: 56, fill: "#ff7a4d" } : { cy: 112, r: 42, fill: "#ff9838" };
  const night = mood === "soir";
  return (
    <svg className="banner-art" viewBox="0 0 560 220" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="banner-fade" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="1" />
        </linearGradient>
        <mask id="banner-mask">
          <rect width="560" height="220" fill="url(#banner-fade)" />
        </mask>
      </defs>
      <g mask="url(#banner-mask)">
        <circle cx="400" cy={sun.cy} r={sun.r + 98} fill="none" stroke="#fff" strokeOpacity="0.07" />
        <circle cx="400" cy={sun.cy} r={sun.r + 60} fill="none" stroke="#fff" strokeOpacity="0.1" />
        <circle cx="400" cy={sun.cy} r={sun.r + 24} fill={sun.fill} fillOpacity="0.2" />
        <circle className="banner-sun" cx="400" cy={sun.cy} r={sun.r} fill={sun.fill} />
        {night ? (
          <g fill="#fff">
            <circle className="banner-star" cx="250" cy="84" r="2" />
            <circle className="banner-star" cx="305" cy="118" r="1.5" style={{ animationDelay: "1.2s" }} />
            <circle className="banner-star" cx="478" cy="80" r="2.2" style={{ animationDelay: "0.6s" }} />
            <circle className="banner-star" cx="528" cy="128" r="1.6" style={{ animationDelay: "2s" }} />
            <circle className="banner-star" cx="352" cy="76" r="1.4" style={{ animationDelay: "1.6s" }} />
            <path d="M505 78a16 16 0 1 0 14 24 13 13 0 0 1-14-24z" fillOpacity="0.85" />
          </g>
        ) : (
          <>
            <circle cx="508" cy="84" r="5" fill="#ee4c74" />
            <circle cx="262" cy="92" r="3" fill="#fff" fillOpacity="0.5" />
            <circle cx="470" cy="92" r="2.5" fill="#fff" fillOpacity="0.6" />
          </>
        )}
        {mood === "fete" && (
          <g className="banner-confetti">
            {[
              [230, 82, "#ffd166", 20], [268, 118, "#0fa89b", -30], [300, 74, "#ee4c74", 50], [332, 138, "#ffd166", 10], [346, 96, "#7c5cd6", -20],
              [462, 76, "#0fa89b", 35], [486, 124, "#ffd166", -45], [520, 96, "#ee4c74", 15], [540, 72, "#7c5cd6", 60], [296, 152, "#ee4c74", -10], [506, 150, "#ffd166", 25],
            ].map(([x, y, color, turn], i) => (
              <rect key={i} x={x as number} y={y as number} width="12" height="5" rx="1.5" fill={color as string} transform={`rotate(${turn} ${x} ${y})`} style={{ animationDelay: `${(i % 5) * 0.4}s` }} />
            ))}
          </g>
        )}
        <g className="banner-wave">
          <path d="M120 172c40-16 70 14 110 0s70-14 110 0 70 14 110 0 70-14 130 0v60H120z" fill={night ? "#0b7d73" : "#0fa89b"} />
          <path d="M100 192c40-14 70 12 110 0s70-12 110 0 70 12 110 0 70-12 150 0v40H100z" fill={night ? "#085e57" : "#0b7d73"} />
        </g>
        {mood === "depart" && (
          // Veille de congés : un îlot et son palmier.
          <g>
            <ellipse cx="292" cy="190" rx="46" ry="12" fill="#ffd9a8" />
            <path d="M290 188c-2-30 2-52 12-72" fill="none" stroke="#7a4a1e" strokeWidth="5" strokeLinecap="round" />
            <g fill="#0fa89b" className="banner-palm">
              <path d="M302 116c-22-14-44-10-56 4 20-6 38-4 56-4z" />
              <path d="M302 116c22-16 46-12 58 2-20-6-40-4-58-2z" />
              <path d="M302 116c-12-22-32-30-50-26 20 4 36 12 50 26z" />
              <path d="M302 116c10-24 30-32 48-28-20 4-36 14-48 28z" />
              <path d="M302 116c-2-22 6-38 20-46-8 14-14 30-20 46z" />
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}
