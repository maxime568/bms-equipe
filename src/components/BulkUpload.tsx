"use client";

import { Glyph } from "./ui";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { uploadDocument } from "@/app/actions";
import { celebrate } from "@/lib/confetti";
import { toast } from "./Toaster";

type Person = { id: string; name: string; former?: boolean };
type Kind = "CONTRAT" | "AVENANT" | "AUTRE";
type Row = {
  file: File;
  folder?: string;
  userId: string;
  kind: Kind;
  state: "todo" | "sending" | "done" | "error";
  error?: string;
};

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

/**
 * Retrouve le salarié dont le prénom ET le nom figurent en entier dans le nom du fichier.
 * Au moindre doute (nom partiel, deux salariés possibles), rien n'est proposé : la RH choisit.
 */
function guess(filename: string, people: { id: string; tokens: string[] }[]) {
  const words = new Set(plain(filename.replace(/\.[a-z0-9]+$/i, "")).split(" "));
  const complete = people.filter((p) => p.tokens.length >= 2 && p.tokens.every((t) => words.has(t)));
  return complete.length === 1 ? complete[0].id : "";
}

/** Lit un tableau CSV (séparateur virgule ou point-virgule, guillemets acceptés). */
function parseCsv(text: string) {
  const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

type Hint = { owner: string; type: string };
const stem = (name: string) => plain(name.replace(/\.[a-z0-9]+$/i, ""));

/**
 * Liste « fichier → propriétaire » (celle préparée en téléchargeant les documents de Factorial).
 * Les colonnes sont reconnues à leur titre : nom d'origine du fichier, propriétaire, type, nom proposé.
 * Un nom de fichier porté par deux personnes différentes est écarté : la RH choisira.
 */
function readList(text: string) {
  const [head, ...lines] = parseCsv(text.replace(/^\uFEFF/, ""));
  if (!head) return null;
  const titles = head.map(plain);
  const col = (...tests: RegExp[]) => tests.map((t) => titles.findIndex((h) => t.test(h))).find((i) => i >= 0) ?? -1;
  const file = col(/origine|original/, /fichier|file/);
  const owner = col(/propri|owner|salari|employ|collab/);
  const type = col(/type/);
  const proposed = col(/propos|nouveau|new/);
  if (file < 0 || owner < 0) return null;
  const hints = new Map<string, Hint | null>();
  const put = (key: string, hint: Hint) => {
    if (!key) return;
    const known = hints.get(key);
    hints.set(key, known === undefined || (known && known.owner === hint.owner) ? hint : null);
  };
  for (const line of lines) {
    const hint = { owner: line[owner] ?? "", type: type >= 0 ? (line[type] ?? "") : "" };
    put(stem(line[file] ?? ""), hint);
    if (proposed >= 0 && proposed !== file) put(stem(line[proposed] ?? ""), hint);
  }
  return hints;
}

/** Certains zips rangent les noms accentués en UTF-8 sans le dire : « ChloÃ© » redevient « Chloé ». */
function fixName(name: string) {
  if ([...name].some((c) => c.charCodeAt(0) > 255)) return name;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(name, (c) => c.charCodeAt(0)));
  } catch {
    return name;
  }
}

const kindOf = (type: string): Kind | null => (/avenant|prolong|annexe|amend/i.test(type) ? "AVENANT" : /contrat|convention|contract/i.test(type) ? "CONTRAT" : type.trim() ? "AUTRE" : null);

const TYPES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

/** Ouvre le fichier dans un nouvel onglet, depuis l'ordinateur : rien n'est envoyé. Sert à vérifier à qui il appartient. */
function preview(file: File) {
  const type = TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
  const url = URL.createObjectURL(new Blob([file], { type }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

const guessKind = (filename: string): Kind => (/avenant|amendment|addendum/i.test(filename) ? "AVENANT" : /contra[ct]|coe|employment/i.test(filename) ? "CONTRAT" : "AUTRE");

/**
 * Dépôt de nombreux documents d'un coup (les contrats téléchargés de Factorial, par exemple).
 * Chaque fichier est rattaché au salarié dont le nom figure dans le nom du fichier ;
 * la RH vérifie et corrige avant d'envoyer. Les fichiers sont chiffrés à l'arrivée.
 */
export function BulkUpload({ people }: { people: Person[] }) {
  // « (parti·e) » est un repère d'affichage : il ne fait pas partie du nom à retrouver dans les fichiers.
  const index = useMemo(() => people.map((p) => ({ id: p.id, tokens: plain(p.name.replace(/\(parti.*\)$/, "")).split(" ").filter((t) => t.length >= 2) })), [people]);
  const [list, setList] = useState<Map<string, Hint | null> | null>(null);
  const [listNote, setListNote] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [checked, setChecked] = useState(false);
  const router = useRouter();
  const patch = (i: number, change: Partial<Row>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...change } : r)));
  // La liste, quand elle connaît le fichier, l'emporte sur ce que le nom du fichier laisse deviner.
  // Dans un zip, le nom du dossier compte aussi : Factorial range parfois les fichiers par salarié.
  const place = (file: File, hints: Map<string, Hint | null> | null, folder = "") => {
    const hint = hints?.get(stem(file.name));
    return { folder, userId: (hint && guess(hint.owner, index)) || guess(file.name, index) || (folder ? guess(`${folder} ${file.name}`, index) : ""), kind: (hint && kindOf(hint.type)) || guessKind(file.name) };
  };
  /** Ouvre un zip dans le navigateur : rien n'est envoyé tant que la RH n'a pas relu la liste. */
  const unzip = async (zip: File) => {
    const { unzipSync } = await import("fflate");
    const out: { file: File; folder: string }[] = [];
    for (const [path, data] of Object.entries(unzipSync(new Uint8Array(await zip.arrayBuffer())))) {
      const parts = fixName(path).split("/");
      const name = parts.pop() ?? "";
      if (!name || name.startsWith(".") || parts.includes("__MACOSX") || !data.length) continue;
      out.push({ file: new File([data as BlobPart], name), folder: parts.join(" ") });
    }
    return out;
  };
  const add = async (files: FileList | null) => {
    if (!files) return;
    const all: File[] = [];
    const folders = new Map<File, string>();
    let broken = "";
    for (const f of files) {
      if (!/\.zip$/i.test(f.name)) all.push(f);
      else
        try {
          for (const inside of await unzip(f)) {
            all.push(inside.file);
            folders.set(inside.file, inside.folder);
          }
        } catch {
          broken = f.name;
        }
    }
    let hints = list;
    const csv = all.find((f) => /\.csv$/i.test(f.name));
    if (csv) {
      const read = readList(await csv.text());
      if (read) {
        hints = read;
        setList(read);
        setListNote(`Liste « ${csv.name} » lue : ${read.size} fichiers décrits.`);
      } else setListNote(`Liste « ${csv.name} » non reconnue : il faut une colonne pour le nom du fichier et une pour le propriétaire.`);
    }
    if (broken) setListNote(`Le zip « ${broken} » n'a pas pu être ouvert : dézippe-le sur ton ordinateur et glisse les fichiers.`);
    const docs = all.filter((f) => !/\.csv$/i.test(f.name));
    setRows((current) => [...current.map((r) => (r.state === "done" || !csv ? r : { ...r, ...place(r.file, hints, r.folder) })), ...docs.map((file) => ({ file, ...place(file, hints, folders.get(file)), state: "todo" as const }))]);
  };

  // Par défaut, les documents des personnes parties ne sont pas déposés : ils restent dans l'archive Factorial.
  const [skipFormer, setSkipFormer] = useState(true);
  const formerIds = useMemo(() => new Set(people.filter((p) => p.former).map((p) => p.id)), [people]);
  const skipped = (r: Row) => skipFormer && formerIds.has(r.userId);
  const ignored = rows.filter((r) => r.state !== "done" && skipped(r)).length;
  const ready = rows.filter((r) => r.state !== "done" && r.userId && !skipped(r));
  const unmatched = rows.filter((r) => !r.userId && r.state !== "done").length;
  const done = rows.filter((r) => r.state === "done").length;

  const send = async () => {
    setRunning(true);
    let sent = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.state === "done" || !row.userId || skipped(row)) continue;
      patch(i, { state: "sending" });
      const form = new FormData();
      form.set("userId", row.userId);
      form.set("kind", row.kind);
      form.set("title", row.file.name.replace(/\.[a-z0-9]+$/i, ""));
      form.set("file", row.file);
      // Mis en attente : le salarié ne le verra qu'une fois vérifié par la RH.
      form.set("hold", "1");
      try {
        const result = await uploadDocument(form);
        patch(i, result.ok ? { state: "done" } : { state: "error", error: result.error });
        if (result.ok) sent++;
      } catch {
        patch(i, { state: "error", error: "Envoi interrompu." });
      }
    }
    setRunning(false);
    router.refresh();
    if (sent) {
      toast(`${sent} document${sent > 1 ? "s" : ""} rangé${sent > 1 ? "s" : ""}.`);
      celebrate();
    }
  };

  return (
    <section className="card rise p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
      <h2 className="h2 mb-1">Déposer plusieurs documents</h2>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        Choisis tous les fichiers d'un coup (par exemple un lot de 100 contrats téléchargés de Factorial). L'outil ne propose un salarié que si son prénom et son nom figurent en entier dans le nom du fichier, et qu'un seul salarié correspond. Dans tous les autres cas, c'est toi qui choisis.
      </p>
      <label
        className="flex cursor-pointer flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-line bg-page px-6 py-10 text-center transition-colors hover:border-brand hover:bg-brand-soft"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <Glyph name="folder" size={28} className="text-muted" />
        <b>Glisse les fichiers ou les zips ici, ou clique pour les choisir</b>
        <span className="text-[13px] text-muted">PDF, JPG, PNG ou DOCX · 8 Mo au plus par fichier</span>
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.docx,.csv,.zip" className="hidden" onChange={(e) => add(e.target.files)} />
      </label>
      <p className="mt-2 text-[13px] text-muted">
        Tu as une liste « fichier → propriétaire » en CSV (celle faite en téléchargeant depuis Factorial) ? Glisse-la avec les fichiers, avant ou après : elle sert à retrouver le salarié et le type, elle n'est pas enregistrée.
        {listNote && <b className="ml-1 text-ink">{listNote}</b>}
      </p>

      {rows.length > 0 && (
        <>
          <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <b>{rows.length}</b> fichier{rows.length > 1 ? "s" : ""} · <span className="text-emerald-700">{done} rangé{done > 1 ? "s" : ""}</span>
              {ignored > 0 && <span className="text-muted"> · {ignored} de personnes parties, non déposés</span>}
              {unmatched > 0 && <span className="text-amber-700"> · {unmatched} sans salarié reconnu : choisis-le dans la liste</span>}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary btn-sm" disabled={running} onClick={() => setRows([])}>
                Vider la liste
              </button>
              <button type="button" className="btn-primary" disabled={running || ready.length === 0 || !checked} onClick={send}>
                {running ? "Envoi en cours…" : `Envoyer ${ready.length} document${ready.length > 1 ? "s" : ""}`}
              </button>
            </div>
          </div>
          <label className="mb-3 flex items-start gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-sm">
            <input type="checkbox" checked={skipFormer} onChange={(e) => setSkipFormer(e.target.checked)} disabled={running} className="mt-0.5 size-4 accent-brand" />
            <span>
              <b>Ne déposer que les documents des salariés présents.</b> Ceux des personnes parties restent dans la liste, grisés, et ne sont pas envoyés. Décoche pour tout déposer.
            </span>
          </label>
          <label className="mb-3 flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 accent-brand" />
            <span>
              <b>J'ai relu la colonne « Salarié » de chaque ligne.</b> Les documents envoyés restent invisibles pour les salariés tant qu'ils ne sont pas validés un par un (ou en bloc) dans la liste « À vérifier » ci-dessous.
            </span>
          </label>
          {running && (
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-brand-soft">
              <div
                className="h-full rounded-full bg-lagoon transition-all duration-300"
                style={{
                  width: `${(done / Math.max(1, done + ready.length)) * 100}%`,
                }}
              />
            </div>
          )}
          <ul className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={`${r.file.name}-${i}`} className={`grid items-center gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_220px_130px_90px] ${r.state !== "done" && skipped(r) ? "opacity-45" : ""}`}>
                <button type="button" className="truncate text-left text-sm underline decoration-line underline-offset-4 hover:text-brand hover:decoration-brand" title={`Ouvrir ${r.file.name} pour vérifier`} onClick={() => preview(r.file)}>
                  {r.file.name}
                </button>
                <select className={`input !py-1.5 text-sm ${r.userId ? "" : "!border-amber-400 bg-amber-50"}`} value={r.userId} disabled={r.state === "done" || running} onChange={(e) => patch(i, { userId: e.target.value })} aria-label="Salarié">
                  <option value="">À qui est ce document ?</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select className="input !py-1.5 text-sm" value={r.kind} disabled={r.state === "done" || running} onChange={(e) => patch(i, { kind: e.target.value as Kind })} aria-label="Type de document">
                  <option value="CONTRAT">Contrat</option>
                  <option value="AVENANT">Avenant</option>
                  <option value="AUTRE">Autre</option>
                </select>
                <span className="text-right text-[13px] font-semibold">
                  {r.state === "done" ? <span className="text-emerald-700">✓ Rangé</span> : r.state === "sending" ? <span className="text-muted">Envoi…</span> : r.state === "error" ? <span className="text-rose-700" title={r.error}>Refusé</span> : r.userId && skipped(r) ? <span className="text-muted">Ignoré</span> : r.userId ? <span className="text-muted">Prêt</span> : <span className="text-amber-700">À vérifier</span>}
                </span>
                {r.state === "error" && <span className="text-[12px] text-rose-700 sm:col-span-4">{r.error}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
