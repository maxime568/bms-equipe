"use client";

import { useState } from "react";
import { giveTotem } from "@/app/actions";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

/** Remise d'un totem par la direction, depuis la carte de la valeur : on clique, on coche la ou les personnes, c'est remis. */
export function TotemGive({ value, label, people }: { value: string; label: string; people: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const { pending, run } = useAction();
  const close = () => {
    setOpen(false);
    setSearch("");
    setPicked([]);
  };
  const shown = people.filter((p) => picked.includes(p.id) || p.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <button type="button" className="btn-secondary btn-sm mt-3 w-full" onClick={() => setOpen(true)}>
        Remettre ce totem
      </button>
      {open && (
        <Modal title={`Totem ${label}`} subtitle="Coche la ou les personnes qui le reçoivent." onClose={close}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(() => giveTotem(data), (ok) => ok && close());
            }}
          >
            <input type="hidden" name="value" value={value} />
            <input className="input" placeholder="Chercher un nom" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
            <div className="max-h-64 overflow-y-auto rounded-xl border border-line">
              {shown.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-[14px] hover:bg-page">
                  <input type="checkbox" name="toId" value={p.id} checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))} className="size-4 accent-brand" />
                  {p.name}
                </label>
              ))}
              {shown.length === 0 && <p className="px-3 py-2 text-[13px] text-muted">Personne à ce nom.</p>}
            </div>
            <input name="note" className="input" maxLength={240} placeholder="Un mot sur le pourquoi (facultatif)" />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={close}>
                Annuler
              </button>
              <button className="btn-primary" disabled={pending || picked.length === 0}>
                {pending ? "Un instant…" : picked.length > 1 ? `Remettre à ${picked.length} personnes` : "Remettre le totem"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
