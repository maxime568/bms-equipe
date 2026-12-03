"use client";

import { useState } from "react";
import { sendKudo } from "@/app/actions";
import { KUDO_KINDS } from "@/lib/kudos";
import { ActionForm } from "./ActionForm";


/** Écrire un bravo : à qui, pour quoi, et un petit mot. */
export function KudoForm({ people }: { people: { id: string; name: string }[] }) {
  const [kind, setKind] = useState("TEAM_PLAYER");
  const [length, setLength] = useState(0);
  return (
    <ActionForm action={sendKudo} submit="Envoyer" reset className="space-y-3" buttonClass="btn-accent w-full">
      <div>
        <label className="label" htmlFor="toId">
          À qui ?
        </label>
        <select id="toId" name="toId" className="input" required defaultValue="">
          <option value="" disabled>
            Choisis un collègue
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <p className="label !mb-0">Quelle valeur BMS ?</p>
      <div className="flex flex-wrap gap-1.5">
        {KUDO_KINDS.map((k) => (
          <button key={k.key} type="button" onClick={() => setKind(k.key)} aria-pressed={kind === k.key} className="flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-[12.5px] font-semibold transition-all" title={k.hint} style={kind === k.key ? { borderColor: k.color, background: `${k.color}1f` } : { borderColor: "var(--color-line)" }}>
            <span className="size-2 rounded-full" style={{ background: k.color }} />
            {k.label}
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="message">
          Ton petit mot (facultatif)
        </label>
        <textarea id="message" name="message" className="input min-h-[92px] py-2" maxLength={240} placeholder="Merci pour ton aide sur…" onChange={(e) => setLength(e.target.value.length)} />
        <p className="mt-1 text-right text-[12px] text-muted">{length} / 240 · visible de toute l'équipe</p>
      </div>
    </ActionForm>
  );
}
