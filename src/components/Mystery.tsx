"use client";

import { useEffect, useState } from "react";
import { celebrate } from "@/lib/confetti";

const KEY = "bms-team-mystere";
type Saved = { day: string; pick: string; found: number; played: number };

/**
 * L'inconnu mystère : un fait insolite, quatre collègues, à toi de deviner. Une énigme par jour.
 * Le score reste dans le navigateur de chacun : c'est un jeu, rien n'est enregistré ni comparé.
 */
export function Mystery({ day, clue, options, answer }: { day: string; clue: string; options: string[]; answer: string }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) ?? "null");
      setSaved(stored && typeof stored === "object" && !Array.isArray(stored) ? stored : null);
    } catch {}
  }, []);
  const pick = saved?.day === day ? saved.pick : null;
  const choose = (name: string) => {
    const next = { day, pick: name, found: (saved?.found ?? 0) + (name === answer ? 1 : 0), played: (saved?.played ?? 0) + 1 };
    setSaved(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    if (name === answer) celebrate();
  };
  return (
    <div>
      <p className="text-[15px] leading-snug font-semibold">« {clue} »</p>
      <p className="mt-1 mb-3 text-[13px] text-muted">{pick ? (pick === answer ? "Bien vu !" : `Raté : c'était ${answer}.`) : "Qui est-ce ?"}</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map((name) => {
          const right = pick && name === answer;
          const wrong = pick === name && name !== answer;
          return (
            <button key={name} type="button" disabled={Boolean(pick)} onClick={() => choose(name)} className={`rounded-xl border-2 px-3 py-2 text-left text-[13px] font-semibold transition-all ${right ? "border-lagoon bg-[#0fa89b1f]" : wrong ? "border-hibiscus bg-[#ee4c741a] text-muted line-through" : pick ? "border-line text-muted" : "border-line bg-white hover:border-brand hover:bg-brand-soft"}`}>
              {name}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-muted">{saved?.played ? `Ton score : ${saved.found} trouvé${saved.found > 1 ? "s" : ""} sur ${saved.played}. ` : ""}Nouvelle énigme demain.</p>
    </div>
  );
}
