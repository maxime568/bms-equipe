#!/usr/bin/env bash
# Essai de BMS Team sur son propre ordinateur, avec les vraies données Factorial.
#
#   scripts/essai-local.sh "/chemin/vers/Factorial_export_complet.xlsx" "2026-12-02T16:24"
#
# Il faut Docker Desktop (pour la base) et Node 20 ou plus. Rien ne sort de l'ordinateur :
# la base tourne en local, aucun e-mail ne part, et le fichier Factorial n'est jamais copié dans le dépôt.
# Pour tout effacer ensuite : docker compose down -v
set -euo pipefail
cd "$(dirname "$0")/.."

FICHIER="${1:-}"
DATE_EXPORT="${2:-}"
if [ -n "$FICHIER" ] && [ ! -f "$FICHIER" ]; then
  echo "Fichier introuvable : $FICHIER" >&2
  exit 1
fi

if [ ! -f .env ]; then
  cat > .env <<ENV
DATABASE_URL="postgresql://team:team@127.0.0.1:5433/team"
NEXTAUTH_SECRET="$(openssl rand -base64 32)"
NEXTAUTH_URL="http://localhost:3000"
DOCUMENTS_KEY="$(openssl rand -base64 32)"
DEV_LOGIN="true"
ENV
  echo "Fichier .env créé (il n'est jamais envoyé sur GitHub)."
fi

docker compose up -d db
echo "Attente de la base…"
until docker compose exec -T db pg_isready -U team -q; do sleep 1; done

npm install --no-fund --no-audit
npx prisma migrate deploy
npm run seed

if [ -n "$FICHIER" ]; then
  npx tsx scripts/import-factorial.ts "$FICHIER" ${DATE_EXPORT:+"$DATE_EXPORT"}
else
  echo "Aucun fichier Factorial indiqué : l'outil démarre avec les salariés fictifs."
  npm run seed:demo
fi

echo
echo "BMS Team démarre sur http://localhost:3000"
echo "Sur la page de connexion, clique sur un nom pour entrer comme cette personne (possible seulement en local)."
npm run dev
