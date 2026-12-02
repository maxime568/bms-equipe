import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Chiffrement des documents (contrats, certificats médicaux) avant leur écriture en base.
 * La clé vient de DOCUMENTS_KEY, connue de l'application seulement : une copie de la base
 * ne suffit pas pour lire les fichiers.
 */
function key() {
  const secret = process.env.DOCUMENTS_KEY ?? "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw new Error("DOCUMENTS_KEY n'est pas défini : les documents ne peuvent pas être chiffrés.");
    return createHash("sha256").update("cle-locale-de-developpement").digest();
  }
  return createHash("sha256").update(secret).digest();
}

const MAGIC = Buffer.from("BMS1");

export function encrypt(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return new Uint8Array(Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]));
}

export function decrypt(stored: Uint8Array): Uint8Array<ArrayBuffer> {
  const buffer = Buffer.from(stored);
  if (!buffer.subarray(0, 4).equals(MAGIC)) throw new Error("Document illisible.");
  const decipher = createDecipheriv("aes-256-gcm", key(), buffer.subarray(4, 16));
  decipher.setAuthTag(buffer.subarray(16, 32));
  return new Uint8Array(Buffer.concat([decipher.update(buffer.subarray(32)), decipher.final()]));
}

/** Chiffre un champ texte (téléphone, adresse, contact d'urgence). Une valeur vide reste vide. */
export function seal(value: string) {
  return value ? `enc:${Buffer.from(encrypt(Buffer.from(value, "utf8"))).toString("base64")}` : "";
}

/** Relit un champ chiffré. Une valeur illisible (clé changée) s'affiche vide plutôt que de bloquer la page. */
export function unseal(stored: string) {
  if (!stored.startsWith("enc:")) return stored;
  try {
    return Buffer.from(decrypt(Buffer.from(stored.slice(4), "base64"))).toString("utf8");
  } catch {
    return "";
  }
}
