"use client";

import { useEffect, useRef } from "react";
import { toast } from "./Toaster";

const COLORS = ["#ff9838", "#0fa89b", "#ee4c74", "#7c5cd6", "#4a2260", "#ffd166"];
const KEY = "bms-team-fetes";

/** Pluie de confettis d'environ deux secondes. Rien si la personne a demandé moins d'animations. */
export function confetti(canvas: HTMLCanvasElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = (canvas.width = window.innerWidth);
  const h = (canvas.height = window.innerHeight);
  const bits = Array.from({ length: 140 }, (_, i) => ({
    x: w / 2 + (Math.random() - 0.5) * 120,
    y: h * 0.35,
    vx: (Math.random() - 0.5) * 16,
    vy: -Math.random() * 14 - 4,
    size: 5 + Math.random() * 6,
    spin: Math.random() * Math.PI,
    color: COLORS[i % COLORS.length],
  }));
  const start = performance.now();
  const frame = (t: number) => {
    const age = t - start;
    ctx.clearRect(0, 0, w, h);
    if (age > 2600) return;
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 1800) / 800);
    for (const b of bits) {
      b.vy += 0.35;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.spin += 0.2;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin);
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Fête les bonnes nouvelles une seule fois : congé validé, note de frais remboursée, anniversaire.
 * Ce qui a déjà été fêté est retenu dans le navigateur, rien n'est enregistré côté serveur.
 */
export function Celebrate({ items }: { items: { id: string; text: string }[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    } catch {}
    const fresh = items.filter((i) => !seen.includes(i.id));
    if (!fresh.length) return;
    try {
      localStorage.setItem(KEY, JSON.stringify([...seen, ...fresh.map((i) => i.id)].slice(-200)));
    } catch {}
    if (canvas.current) confetti(canvas.current);
    fresh.slice(0, 2).forEach((i) => toast(i.text));
  }, [items]);
  return <canvas ref={canvas} className="pointer-events-none fixed inset-0 z-[60]" aria-hidden="true" />;
}
