# BMS Team

Outil RH interne de BMS International : congés, télétravail, justificatifs, documents et organigramme. Il remplace Factorial.

Même base technique et même design que BMS Talent : Next.js 15, TypeScript, Tailwind v4, Prisma + PostgreSQL, connexion Google `@bms-inter.com`, hébergement Render.

## Ce que fait la V1

| Écran | Contenu |
| --- | --- |
| **Mon espace** | Soldes de congés et de télétravail, absences à venir et passées, calendrier de l'année, demande d'absence (aussi sur téléphone), déclaration d'un jour férié travaillé |
| **À valider** | Demandes de l'équipe : solde après la demande, collègues absents sur la période, Approuver ou Refuser |
| **Calendrier d'équipe** | Qui est absent, par mois et par équipe. Le type d'absence n'est visible que par le manager et la RH |
| **Organigramme** | Qui rend compte à qui, et par équipe. Il route les validations |
| **Mes documents** | Contrat et avenants déposés par la RH, justificatifs joints aux absences |
| **Vue RH** | Absences du mois, soldes, projection de fin d'année, banque maladie, fiches salariés, messages, export Excel |
| **Réglages** | Toutes les règles (jours par an, report, télétravail, maladie, relance), jours fériés, types d'absence, envoi des e-mails, journal |

## Règles intégrées

Elles sont dans `src/lib/rules.ts`, testées dans `src/lib/rules.test.ts`, et réglables dans **Réglages** sans toucher au code.

- **Congés** : 22 jours par année civile, au prorata l'année d'arrivée et de départ, arrondis au demi-jour.
- **Décompte** : jours ouvrés du lundi au vendredi, hors jours fériés. Le dernier mercredi du mois, l'après-midi est offerte et ne compte pas.
- **Report** : 5 jours au plus passent sur l'année suivante.
- **Solde négatif** : autorisé, avec une alerte pour le salarié et le manager.
- **Jour férié travaillé** : déclaré par le salarié, validé par le manager, un jour de congé s'ajoute.
- **Télétravail** : 10 jours par an, au même prorata.
- **Maladie** : simple déclaration. La banque de jours (15 par an après 12 mois, 1 par mois du 7e au 12e, cumul sans plafond) n'est visible que par la RH. Certificat au-delà de 3 jours.
- **Validation** : toujours le manager direct, ou le remplaçant que le salarié désigne. La direction (illimité) n'a pas de validation.
- **Fin de contrat** : dès que la date de sortie est saisie, les droits de l'année sont recalculés.
- **Workers' Rights Act** : une case par salarié indique si ses congés non pris au-delà du report sont à payer.

## Confidentialité et sécurité

- **Aucune donnée de salarié dans le dépôt.** Le jeu de démonstration est fictif. `.gitignore` bloque `data/`, les fichiers Excel et CSV, et les `.env`.
- **Aucun salaire dans l'outil.**
- **Documents chiffrés** (AES-256-GCM) avant d'être écrits en base, avec une clé connue de l'application seulement (`DOCUMENTS_KEY`).
- **Droits vérifiés côté serveur** à chaque action : un salarié voit les siens, un manager son équipe, la RH tout. Les certificats et les contrats ne sont jamais visibles par le manager.
- **Journal** des validations, ajustements, exports et documents ouverts par la RH.
- **Connexion** Google limitée au domaine BMS ; un compte doit exister et être actif. Session de 12 heures.
- **Base de données** sans accès depuis Internet (`ipAllowList: []`).
- **E-mails** : rien ne part tant qu'un administrateur n'a pas coché l'envoi dans Réglages. Les messages sont enregistrés dans Vue RH › Messages.

## Lancer en local

```bash
cp .env.example .env        # puis DEV_LOGIN="true"
npm install
npx prisma migrate deploy
npm run seed:demo           # réglages par défaut + entreprise fictive
npm run dev
```

Vérifications : `npm test` (règles), `npm run typecheck`, `npm run lint`, `node e2e/parcours.js` (parcours complet dans le navigateur, sur les données de démonstration).

## Mettre en ligne sur Render

1. Dans Render : **New › Blueprint**, choisir ce dépôt. `render.yaml` crée l'application, la base et la tâche quotidienne.
2. Renseigner `DEMO_PASSWORD` : la démonstration (salariés fictifs) est alors accessible avec ce mot de passe.
3. Passage en réel : créer l'ID client OAuth Google, renseigner `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS` et `NEXTAUTH_URL`, puis mettre `DEV_LOGIN` à `false`.

## À venir

- Reprise depuis Factorial : salariés, managers, soldes, reports et historique des absences.
- Un mois en parallèle de Factorial, puis coupure.
