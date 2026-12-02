/**
 * Reprise Factorial en ligne de commande, pour un essai en local :
 *   npx tsx scripts/import-factorial.ts /chemin/vers/Factorial_export_complet.xlsx "2026-12-02T16:24"
 * Le fichier reste hors du dépôt. En ligne, la reprise se fait dans Réglages › Reprise Factorial.
 */
import { readFileSync } from "node:fs";
import { importFactorial } from "../src/lib/factorial";

const [path, stamp] = process.argv.slice(2);
if (!path) {
  console.error("Indique le chemin du classeur exporté de Factorial.");
  process.exit(1);
}
importFactorial(readFileSync(path), { dataDate: stamp ? new Date(`${stamp}:00+04:00`) : new Date(), actor: "ligne de commande" })
  .then((r) => {
    // Résumé sans aucun nom : seulement des comptages.
    console.log({ ...r, aligned: `${r.aligned.length} solde(s) recalé(s), écarts : ${r.aligned.map((a) => a.delta).join(", ") || "aucun"}`, warnings: r.warnings.length });
    process.exit(0);
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
