export const MAX_FILE_SIZE = 8 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string[]; magic: number[] }[] = [
  { mime: "application/pdf", ext: ["pdf"], magic: [0x25, 0x50, 0x44, 0x46] },
  { mime: "image/jpeg", ext: ["jpg", "jpeg"], magic: [0xff, 0xd8, 0xff] },
  { mime: "image/png", ext: ["png"], magic: [0x89, 0x50, 0x4e, 0x47] },
  { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: ["docx"], magic: [0x50, 0x4b, 0x03, 0x04] },
];

/**
 * Valide un fichier envoyé par formulaire : taille, extension, et signature réelle du fichier
 * (le type annoncé par le navigateur ne suffit pas). Renvoie une erreur ou null.
 */
export async function validateFile(file: File): Promise<string | null> {
  if (file.size > MAX_FILE_SIZE) return "Le fichier dépasse 8 Mo.";
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const kind = SIGNATURES.find((s) => s.ext.includes(ext) && s.magic.every((b, i) => head[i] === b));
  return kind ? null : "Formats acceptés : PDF, JPG, PNG ou DOCX.";
}

/** Type MIME déduit de l'extension, pour ne jamais resservir un type fourni par l'expéditeur. */
export function safeMimeType(filename: string) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return SIGNATURES.find((s) => s.ext.includes(ext))?.mime ?? "application/octet-stream";
}

export function getFile(form: FormData, name: string): File | null {
  const f = form.get(name);
  return f instanceof File && f.size > 0 ? f : null;
}

/** Nom de fichier pour l'en-tête de téléchargement. Un nom coupé au milieu d'un emoji ne doit pas faire planter l'ouverture. */
export function headerFilename(name: string) {
  try {
    return encodeURIComponent(name);
  } catch {
    return encodeURIComponent(name.replace(/[\uD800-\uDFFF]/g, "")) || "document";
  }
}
