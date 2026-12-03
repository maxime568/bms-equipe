"use client";

import { useState } from "react";
import { giveTotem } from "@/app/actions";
import { VALUES } from "@/lib/kudos";
import { ActionForm } from "./ActionForm";

/** Remise d'un totem par la direction : la valeur, la ou les personnes, et pourquoi. */
export function TotemForm({ people }: { people: { id: string; name: string }[] }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const shown = people.filter((p) => picked.includes(p.id) || p.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <ActionForm action={giveTotem} submit="Remettre le totem" className="space-y-3" buttonClass="btn-primary w-full">
      <div>
        <label className="label" htmlFor="value">
          Quelle valeur ?
        </label>
        <select id="value" name="value" className="input" required defaultValue="">
          <option value="" disabled>
            Choisis une valeur
          </option>
          {VALUES.map((v) => (
            <option key={v.key} value={v.key}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="totem-search">
          À qui ? {picked.length > 0 && <span className="font-normal text-muted">· {picked.length} choisi{picked.length > 1 ? "s" : ""}</span>}
        </label>
        <input id="totem-search" className="input mb-2" placeholder="Chercher un nom" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="max-h-44 overflow-y-auto rounded-xl border border-line">
          {shown.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13.5px] hover:bg-page">
              <input type="checkbox" name="toId" value={p.id} checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))} className="size-4 accent-brand" />
              {p.name}
            </label>
          ))}
          {shown.length === 0 && <p className="px-3 py-2 text-[13px] text-muted">Personne à ce nom.</p>}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="note">
          Pourquoi ? (facultatif)
        </label>
        <textarea id="note" name="note" className="input min-h-[64px] py-2" maxLength={240} placeholder="Ce qui a été dit au débrief" />
      </div>
    </ActionForm>
  );
}
