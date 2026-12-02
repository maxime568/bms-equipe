"use client";

import { useEffect, useState } from "react";

/** Nombre qui grimpe jusqu'à sa valeur à l'affichage. */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      setShown(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <>{(Math.round(shown * 2) / 2).toLocaleString("fr-FR")}</>;
}

/** Jauge circulaire : la part restante d'un compteur, qui se remplit à l'affichage. */
export function Gauge({ value, total, color, children, size = 132 }: { value: number; total: number; color: string; children: React.ReactNode; size?: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const radius = 52;
  const length = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="11" className="ring-track" />
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="11" strokeLinecap="round" stroke={color} strokeDasharray={length} strokeDashoffset={ready ? length * (1 - ratio) : length} className="ring-value" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
