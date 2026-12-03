"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; short?: string; icon: keyof typeof ICONS; count?: number };

const ICONS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  check: "M9 12.5l2.2 2.2L15.5 10M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  calendar: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  org: "M12 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm0 4v4m-7 6v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2M5 18a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-7-6v6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  doc: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm7 0v5h5M9 13h6M9 17h6",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8-3a8 8 0 0 0-.2-1.6l2-1.5-2-3.4-2.3 1a8 8 0 0 0-2.7-1.6L14.4 2h-4l-.4 2.9a8 8 0 0 0-2.7 1.6l-2.3-1-2 3.4 2 1.5a8 8 0 0 0 0 3.2l-2 1.5 2 3.4 2.3-1a8 8 0 0 0 2.7 1.6l.4 2.9h4l.4-2.9a8 8 0 0 0 2.7-1.6l2.3 1 2-3.4-2-1.5c.1-.5.2-1 .2-1.6z",
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

/** Menu latéral (ordinateur). */
export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="hidden flex-col gap-1 md:flex">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link key={item.href} href={item.href} className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-all duration-200 ${active ? "bg-white/15 font-semibold text-white" : "text-white/75 hover:translate-x-0.5 hover:bg-white/10 hover:text-white"}`}>
            <Icon name={item.icon} />
            <span className="flex-1">{item.label}</span>
            {item.count ? <span className="pulse-dot rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-ink">{item.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barre d'onglets en bas de l'écran (téléphone). */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  // Cinq onglets au plus sur téléphone : quand il y en a davantage, l'organigramme reste accessible sur ordinateur.
  if (items.length > 5) items = items.filter((item) => item.href !== "/organigramme");
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line bg-white/92 px-1 pt-1.5 backdrop-blur-md md:hidden">
      {items.slice(0, 5).map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link key={item.href} href={item.href} className={`relative flex min-w-[58px] flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-semibold transition-colors ${active ? "text-brand" : "text-muted"}`}>
            <span className={`transition-transform duration-300 ${active ? "-translate-y-0.5 scale-110" : ""}`}>
              <Icon name={item.icon} />
            </span>
            {item.short ?? item.label}
            {item.count ? <span className="absolute top-0 right-2 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-ink">{item.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
