"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRequest, declareHolidayWorked, previewRequest } from "@/app/actions";
import { MONTHS, addDays, formatDate, isLastWednesday, parseYmd, utc, ymd, type Part } from "@/lib/rules";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

export type TypeLite = {
  id: string;
  name: string;
  color: string;
  counter: string;
  needsApproval: boolean;
  rhOnly: boolean;
  attachment: boolean;
};
type Preview = Awaited<ReturnType<typeof previewRequest>>;

type Props = {
  types: TypeLite[];
  /** Jours fériés : date → nom. */
  holidays: Record<string, string>;
  lastWednesdayOff: boolean;
  today: string;
  managerName: string | null;
  /** Collègues proposés comme valideur remplaçant. */
  people: { id: string; name: string }[];
  /** Jours déjà posés par la personne, pour les montrer dans le calendrier. */
  taken: Record<string, string>;
  /** La RH pose une absence pour quelqu'un d'autre. */
  forUser?: { id: string; name: string };
  label?: string;
  className?: string;
  floating?: boolean;
};

const DOW = ["L", "M", "M", "J", "V", "S", "D"];
const fr = (n: number) => (Math.round(n * 2) / 2).toLocaleString("fr-FR");

export function RequestDialog(props: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <>
      <button type="button" className={props.className ?? `btn-accent ${props.floating ? "max-md:hidden" : ""}`} onClick={() => setOpen(true)}>
        <span className="text-lg leading-none" aria-hidden="true">
          +
        </span>
        {props.label ?? "Poser une absence"}
      </button>
      {/* Sur téléphone : gros bouton rond toujours sous le pouce, rendu à la racine de la page. */}
      {props.floating &&
        mounted &&
        createPortal(
          <button type="button" onClick={() => setOpen(true)} className="btn-accent fixed right-4 bottom-24 z-30 !size-14 !rounded-full !p-0 text-3xl shadow-lg md:hidden" aria-label="Poser une absence">
            +
          </button>,
          document.body,
        )}
      {open && <RequestForm {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function RequestForm({ types, holidays, lastWednesdayOff, today, managerName, people, taken, forUser, onClose }: Props & { onClose: () => void }) {
  const usable = types.filter((t) => !t.rhOnly || forUser);
  const [typeId, setTypeId] = useState(usable[0]?.id ?? "");
  const [half, setHalf] = useState(false);
  const [part, setPart] = useState<Part>("MATIN");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const first = parseYmd(today)!;
  const [month, setMonth] = useState(() => utc(first.getUTCFullYear(), first.getUTCMonth(), 1));
  const [comment, setComment] = useState("");
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [delegateId, setDelegateId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { pending, run } = useAction();
  const type = usable.find((t) => t.id === typeId);
  const effectiveEnd = half ? start : (end ?? start);

  // Aperçu en direct : jours décomptés, solde après, collègues absents.
  useEffect(() => {
    if (!start || !typeId) return setPreview(null);
    let stale = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const result = await previewRequest({
        typeId,
        start,
        end: effectiveEnd ?? start,
        part: half ? part : "JOURNEE",
        forUserId: forUser?.id,
      });
      if (!stale) {
        setPreview(result);
        setLoading(false);
      }
    }, 140);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [typeId, start, effectiveEnd, half, part, forUser?.id]);

  const pick = (day: string) => {
    if (half || !start || end) {
      setStart(day);
      setEnd(null);
    } else if (day < start) {
      setEnd(start);
      setStart(day);
    } else setEnd(day);
  };

  const cells: (Date | null)[] = [];
  const offset = (month.getUTCDay() + 6) % 7;
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = month; d.getUTCMonth() === month.getUTCMonth(); d = addDays(d, 1)) cells.push(d);
  const rangeEnd = end ?? (!half && start && hover && hover > start ? hover : start);

  const submit = () => {
    const form = new FormData();
    form.set("typeId", typeId);
    form.set("start", start ?? "");
    form.set("end", effectiveEnd ?? "");
    form.set("part", half ? part : "JOURNEE");
    form.set("comment", comment);
    if (delegateOpen && delegateId) form.set("delegateId", delegateId);
    if (forUser) form.set("forUserId", forUser.id);
    const file = fileRef.current?.files?.[0];
    if (file) form.set("file", file);
    run(() => createRequest(form), (ok) => ok && onClose());
  };

  const ok = preview && !("error" in preview) ? preview : null;
  const error = preview && "error" in preview ? preview.error : null;

  return (
    <Modal title={forUser ? `Absence de ${forUser.name}` : "Poser une absence"} subtitle={forUser ? "Enregistrée directement, sans validation." : undefined} onClose={onClose} wide>
      <div className="mb-5 flex flex-wrap gap-2">
        {usable.map((t) => {
          const active = t.id === typeId;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeId(t.id)}
              className="flex items-center gap-2 rounded-full border-2 px-3.5 py-2 text-sm font-semibold transition-all duration-200"
              style={
                active
                  ? {
                      borderColor: t.color,
                      background: `${t.color}1a`,
                      transform: "scale(1.04)",
                    }
                  : { borderColor: "var(--color-line)" }
              }
            >
              <span className="size-2.5 rounded-full" style={{ background: t.color }} />
              {t.name}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-[1fr_260px]">
        <div>
          <div className="mb-4 inline-flex rounded-full bg-brand-soft p-1 text-sm font-semibold">
            {[false, true].map((value) => (
              <button
                key={String(value)}
                type="button"
                onClick={() => {
                  setHalf(value);
                  setEnd(null);
                }}
                className={`rounded-full px-4 py-1.5 transition-all duration-200 ${half === value ? "bg-white text-ink shadow-sm" : "text-muted"}`}
              >
                {value ? "Demi-journée" : "Un ou plusieurs jours"}
              </button>
            ))}
          </div>

          <div className="mb-2 flex items-center justify-between">
            <button type="button" className="flex size-9 items-center justify-center rounded-full border border-line hover:border-ink" onClick={() => setMonth(utc(month.getUTCFullYear(), month.getUTCMonth() - 1, 1))} aria-label="Mois précédent">
              ‹
            </button>
            <div className="display text-lg capitalize">
              {MONTHS[month.getUTCMonth()]} {month.getUTCFullYear()}
            </div>
            <button type="button" className="flex size-9 items-center justify-center rounded-full border border-line hover:border-ink" onClick={() => setMonth(utc(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))} aria-label="Mois suivant">
              ›
            </button>
          </div>
          <div key={ymd(month)} className="fade grid grid-cols-7 gap-y-1 text-center" onMouseLeave={() => setHover(null)}>
            {DOW.map((d, i) => (
              <div key={i} className="pb-1 text-[11px] font-semibold text-muted">
                {d}
              </div>
            ))}
            {cells.map((date, i) => {
              if (!date) return <div key={i} />;
              const key = ymd(date);
              const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
              const holiday = holidays[key];
              const off = weekend || Boolean(holiday);
              const inRange = start && rangeEnd && key >= start && key <= rangeEnd;
              const edge = key === start || key === rangeEnd;
              const lastWed = lastWednesdayOff && isLastWednesday(date) && !off;
              return (
                <div key={key} className={`relative py-0.5 ${inRange && !edge ? "bg-brand-soft" : ""} ${inRange && key === start && rangeEnd !== start ? "rounded-l-full bg-brand-soft" : ""} ${inRange && key === rangeEnd && rangeEnd !== start ? "rounded-r-full bg-brand-soft" : ""}`}>
                  <button
                    type="button"
                    onClick={() => pick(key)}
                    onMouseEnter={() => setHover(key)}
                    title={holiday ?? (lastWed ? "Dernier mercredi du mois : après-midi offerte" : undefined)}
                    className={`day mx-auto w-9 text-[14px] font-semibold ${edge ? "bg-ink text-white" : off ? "text-gray-300" : "text-ink hover:bg-brand-soft"} ${key === today && !edge ? "ring-2 ring-accent" : ""} ${lastWed && !edge ? "hatch" : ""}`}
                  >
                    {date.getUTCDate()}
                    {holiday && <span className="absolute bottom-0.5 size-1.5 rounded-full bg-accent" />}
                    {taken[key] && !edge && <span className="absolute top-0.5 right-0.5 size-2 rounded-full ring-2 ring-white" style={{ background: taken[key] }} />}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-accent" /> Jour férié
            </span>
            {lastWednesdayOff && (
              <span className="flex items-center gap-1.5">
                <span className="hatch size-3 rounded-full border border-line" /> Après-midi offerte
              </span>
            )}
          </div>

          {half && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              {(["MATIN", "APRES_MIDI"] as const).map((p) => (
                <button key={p} type="button" onClick={() => setPart(p)} className={`rounded-2xl border-2 px-3 py-3 text-sm font-semibold transition-all ${part === p ? "border-ink bg-brand-soft" : "border-line"}`}>
                  {p === "MATIN" ? "Matin" : "Après-midi"}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div
            className="rounded-3xl p-5 text-center transition-colors duration-300"
            style={{
              background: type ? `${type.color}14` : "var(--color-brand-soft)",
            }}
          >
            {!start ? (
              <p className="py-6 text-sm text-muted">{half ? "Choisis le jour dans le calendrier." : "Choisis le premier jour, puis le dernier."}</p>
            ) : error ? (
              <p className="py-4 text-sm font-semibold text-rose-700">{error}</p>
            ) : ok ? (
              <div className={loading ? "opacity-50 transition-opacity" : "transition-opacity"}>
                <div key={ok.days} className="display rise text-[64px] leading-none" style={{ color: type?.color }}>
                  {fr(ok.days)}
                </div>
                <div className="text-sm font-semibold">{ok.days >= 2 ? "jours décomptés" : "jour décompté"}</div>
                <div className="mt-1 text-[13px] text-muted">{ok.label}</div>
                {ok.after !== null && (
                  <div className={`mt-3 rounded-full px-3 py-1.5 text-[13px] font-semibold ${ok.after < 0 ? "bg-rose-100 text-rose-800" : "bg-white text-ink"}`}>
                    {ok.counter === "TELETRAVAIL" ? "Télétravail restant" : "Solde après"} : {fr(ok.after)} j
                  </div>
                )}
              </div>
            ) : (
              <p className="py-6 text-sm text-muted">Calcul…</p>
            )}
          </div>
          {ok?.warnings.map((w) => (
            <p key={w} className="fade rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
              {w}
            </p>
          ))}
          {ok && ok.overlaps.length > 0 && (
            <p className="fade rounded-2xl bg-brand-soft px-3.5 py-2.5 text-[13px] text-ink">
              <b>{ok.overlaps.length === 1 ? "1 collègue absent" : `${ok.overlaps.length} collègues absents`} sur cette période :</b> {ok.overlaps.join(", ")}.
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="rq-comment">
            Un mot pour ton manager (facultatif)
          </label>
          <textarea id="rq-comment" className="input" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        <div className="space-y-3">
          {type?.attachment && (
            <div>
              <label className="label" htmlFor="rq-file">
                Justificatif (visible par la RH seulement)
              </label>
              <input id="rq-file" ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="input !py-2 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-soft file:px-3 file:py-1 file:text-[13px] file:font-semibold" />
            </div>
          )}
          {!forUser && type?.needsApproval && (
            <div>
              {!delegateOpen ? (
                <p className="text-[13px] text-muted">
                  {managerName ? (
                    <>
                      Validation par <b className="text-ink">{managerName}</b>.{" "}
                    </>
                  ) : (
                    "Pas de validation nécessaire. "
                  )}
                  {managerName && (
                    <button type="button" className="link" onClick={() => setDelegateOpen(true)}>
                      Absent·e ? Choisir un remplaçant
                    </button>
                  )}
                </p>
              ) : (
                <>
                  <label className="label" htmlFor="rq-delegate">
                    Valideur remplaçant
                  </label>
                  <select id="rq-delegate" className="input" value={delegateId} onChange={(e) => setDelegateId(e.target.value)}>
                    <option value="">{managerName ?? "Mon manager"}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}
          {!forUser && type && !type.needsApproval && <p className="text-[13px] text-muted">Simple déclaration : ton manager et la RH sont prévenus, sans validation.</p>}
        </div>
      </div>

      <div className="sticky -bottom-5 -mx-5 mt-5 -mb-5 flex justify-end gap-2 border-t border-line bg-white px-5 pt-4 pb-5 md:static md:mx-0 md:mb-0 md:border-0 md:px-0 md:pb-0">
        <button type="button" className="btn-secondary" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn-primary min-w-40" disabled={!ok || pending || loading} onClick={submit}>
          {pending ? "Envoi…" : type?.needsApproval && !forUser && managerName ? "Envoyer la demande" : "Enregistrer"}
        </button>
      </div>
    </Modal>
  );
}

/** Jour férié travaillé : le salarié le déclare, son manager valide, un jour de congé s'ajoute au solde. */
export function HolidayWorkedDialog({ holidays, className = "btn-secondary" }: { holidays: { date: string; name: string }[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        J'ai travaillé un jour férié
      </button>
      {open && (
        <Modal title="Jour férié travaillé" subtitle="Une fois validé par ton manager, un jour de congé s'ajoute à ton solde." onClose={() => setOpen(false)}>
          {holidays.length === 0 ? (
            <p className="text-sm text-muted">Aucun jour férié récent à déclarer.</p>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                run(() => declareHolidayWorked(data), (ok) => ok && setOpen(false));
              }}
            >
              <div>
                <label className="label" htmlFor="hw-date">
                  Quel jour férié ?
                </label>
                <select id="hw-date" name="date" className="input" required>
                  {holidays.map((h) => (
                    <option key={h.date} value={h.date}>
                      {formatDate(parseYmd(h.date)!)} · {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="half" value="1" className="size-4 accent-brand" />
                Seulement une demi-journée
              </label>
              <div>
                <label className="label" htmlFor="hw-comment">
                  Commentaire (facultatif)
                </label>
                <input id="hw-comment" name="comment" className="input" maxLength={200} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                  Annuler
                </button>
                <button className="btn-primary" disabled={pending}>
                  {pending ? "Envoi…" : "Déclarer"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
