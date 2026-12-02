/**
 * Exécuté une fois au démarrage du serveur.
 * Sur Render, l'adresse publique est fournie dans RENDER_EXTERNAL_URL : elle sert d'adresse
 * de l'outil tant que NEXTAUTH_URL n'est pas renseigné (nom de domaine BMS).
 */
export function register() {
  if (!process.env.NEXTAUTH_URL && process.env.RENDER_EXTERNAL_URL) {
    process.env.NEXTAUTH_URL = process.env.RENDER_EXTERNAL_URL;
  }
}
