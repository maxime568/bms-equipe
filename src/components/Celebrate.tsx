"use client";

import { useEffect } from "react";
import { celebrate } from "@/lib/confetti";
import { toast } from "./Toaster";

const KEY = "bms-team-fetes";

/**
 * Fête les bonnes nouvelles une seule fois : congé validé, note de frais remboursée, bravo reçu, anniversaire.
 * Ce qui a déjà été fêté est retenu dans le navigateur, rien n'est enregistré côté serveur.
 */
export function Celebrate({ items }: { items: { id: string; text: string }[] }) {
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
    celebrate();
    fresh.slice(0, 2).forEach((i) => toast(i.text));
  }, [items]);
  return null;
}
