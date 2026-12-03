# BMS Team

Outil RH interne de BMS International : congés, télétravail, justificatifs, documents et organigramme. Il remplace Factorial.

Même base technique et même design que BMS Talent : Next.js 15, TypeScript, Tailwind v4, Prisma + PostgreSQL, connexion Google `@bms-inter.com`, hébergement Render.

## Ce que fait la V1

| Écran | Contenu |
| --- | --- |
| **Mon espace** | Soldes de congés et de télétravail, absences à venir et passées, calendrier de l'année, demande d'absence (aussi sur téléphone), déclaration d'un jour férié travaillé |
| **À valider** | Demandes de l'équipe : solde après la demande, collègues absents sur la période, Approuver ou Refuser |
| **Notes de frais** | Chacun dépose sa dépense avec le ticket ou la facture (aussi en photo depuis le téléphone). Le manager valide, puis la Finance télécharge les justificatifs, marque les remboursements et exporte en Excel |
| **Calendrier d'équipe** | Qui est absent, par mois et par équipe. Le type d'absence n'est visible que par le manager et la RH |
| **Organigramme** | Qui rend compte à qui, et par équipe. Il route les validations |
| **Mon profil** | Poste, équipe, manager, dates, contrat et avenants déposés par la RH, justificatifs, coordonnées et contact d'urgence |
| **Vue RH** | Dépôt groupé de documents (rattachés au salarié d'après le nom du fichier), absences du mois, soldes, statistiques (congés, arrêts maladie et télétravail par mois et par équipe), projection de fin d'année, banque maladie, fiches salariés, espace de chaque salarié tel qu'il le voit, messages, export Excel |
| **Réglages** | Reprise Factorial, toutes les règles (jours par an, report, télétravail, maladie), jours fériés, types d'absence, envoi des e-mails, journal |

## Règles intégrées

Elles sont dans `src/lib/rules.ts`, testées dans `src/lib/rules.test.ts`, et réglables dans **Réglages** sans toucher au code.

- **Congés** : 22 jours par année civile, au prorata l'année d'arrivée et de départ, arrondis au demi-jour.
- **Décompte** : jours ouvrés du lundi au vendredi, hors jours fériés. Le dernier mercredi du mois, l'après-midi est offerte et ne compte pas.
- **Report** : 5 jours au plus passent sur l'année suivante.
- **Solde négatif** : autorisé, avec une alerte pour le salarié et le manager.
- **Jour férié travaillé** : déclaré par le salarié, validé par le manager, un jour de congé s'ajoute.
- **Télétravail** : 10 jours par an, au même prorata.
- **Maladie** : simple déclaration. La banque de jours (15 par an après 12 mois, 1 par mois du 7e au 12e, cumul sans plafond) n'est visible que par la RH. Certificat au-delà de 3 jours.
- **Notes de frais** : justificatif obligatoire. Le manager direct valide (la direction et les personnes sans manager partent directement à la Finance). Le justificatif n'est visible que par son auteur, son manager et la Finance, pas par la RH. L'accès Finance se coche sur la fiche du salarié, par un administrateur.
- **Validation** : toujours le manager direct, ou le remplaçant que le salarié désigne. La direction (illimité) n'a pas de validation.
- **Fin de contrat** : dès que la date de sortie est saisie, les droits de l'année sont recalculés.
- **Workers' Rights Act** : une case par salarié indique si ses congés non pris au-delà du report sont à payer.

## Confidentialité et sécurité

- **Aucune donnée de salarié dans le dépôt.** Le jeu de démonstration est fictif. `.gitignore` bloque `data/`, les fichiers Excel et CSV, et les `.env`. La reprise Factorial se fait en déposant le fichier dans l'outil : il est lu, puis oublié.
- **Aucun salaire dans l'outil**, ni IBAN, ni numéro d'identité. De l'onglet « Données sensibles » de Factorial, seule la date de naissance est lue.
- **Chiffrement** (AES-256-GCM, clé `DOCUMENTS_KEY` connue de l'application seulement) : contrats, avenants, certificats médicaux, téléphone, adresse et contact d'urgence. Une copie de la base ne suffit pas pour les lire.
- **Droits vérifiés côté serveur** à chaque page et à chaque action :
  - un salarié voit ses données ; un manager voit les absences de son équipe ; la RH et les administrateurs voient tout ;
  - contrats, certificats, coordonnées et banque maladie ne sont jamais visibles par le manager ;
  - le calendrier d'équipe montre « Absent·e » sans le motif à ceux qui n'ont pas le droit de le voir ;
  - seul un administrateur donne les droits RH ou administrateur, et modifie la fiche d'un administrateur ;
  - un valideur remplaçant doit être un manager ou la RH.
- **Dépôt groupé** : un document déposé en lot reste invisible pour le salarié tant que la RH ne l'a pas vérifié ; l'outil ne propose un salarié que si son prénom et son nom figurent en entier dans le nom du fichier.
- **Journal** : validations, ajustements, exports, reprises, fiches et espaces de salariés consultés par la RH, documents ouverts.
- **Connexion** Google limitée au domaine BMS ; le compte doit exister et être actif (un départ coupe l'accès à la requête suivante). Session de 12 heures.
- **Démonstration** : la connexion par mot de passe ne donne accès qu'aux comptes fictifs, et elle se ferme d'elle-même dès que la base contient de vrais salariés.
- **Navigateur** : politique de contenu stricte, aucune inclusion dans une autre page, HTTPS imposé ; les fichiers servis sont isolés (`sandbox`) et leur type vient de leur signature, pas du nom envoyé.
- **Base de données** sans accès depuis Internet (`ipAllowList: []`).
- **E-mails** : rien ne part tant qu'un administrateur n'a pas coché l'envoi dans Réglages.

À faire avant d'ouvrir à toute l'entreprise : sauvegardes de la base vérifiées, et une relecture par l'IT.

## Reprise depuis Factorial

Dans **Réglages › Reprise Factorial**, un administrateur dépose le classeur « export complet » et indique la date de l'export. L'outil reprend :

- les salariés actifs (poste, équipe, dates, coordonnées) et l'organigramme ;
- les anciens salariés, sans accès ni coordonnées, pour l'historique de l'effectif (arrivées, départs) ; le valideur des absences l'emporte sur le manager quand ils diffèrent ;
- tout l'historique des absences, avec le nombre de jours de Factorial ;
- les soldes de l'année : report, jours fériés travaillés, et un contrôle que le solde recalculé retombe sur celui de Factorial.

La reprise peut être relancée pendant toute la période en parallèle : ce qui venait de Factorial est remplacé, ce qui a été saisi dans BMS Team n'est jamais touché. Les demandes encore en attente de validation dans Factorial ne sont pas dans l'export : elles arrivent à la reprise suivante, une fois validées.

## Essayer chez soi avec les vraies données

Avec Docker Desktop et Node 20 ou plus :

```bash
scripts/essai-local.sh "/chemin/vers/Factorial_export_complet.xlsx" "2026-12-02T16:24"
```

La base tourne sur l'ordinateur, le fichier Factorial n'est pas copié dans le dépôt, aucun e-mail ne part. Sur la page de connexion, un clic sur un nom permet d'entrer comme cette personne (en local seulement). Pour tout effacer : `docker compose down -v`.

Un essai en ligne avec des salariés fictifs seulement est aussi possible, gratuitement : Blueprint Render avec `render.demo.yaml`.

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

L'outil est servi sur `https://team.bms-inter.com` et n'a pas de base à lui : il utilise l'instance PostgreSQL de BMS Talent, dans une base séparée `bms_team`, créée toute seule au premier démarrage.

1. Dans le client OAuth Google de BMS Talent, ajouter l'URI de redirection `https://team.bms-inter.com/api/auth/callback/google`.
2. Dans Render : **New › Blueprint**, choisir ce dépôt. `render.yaml` crée l'application (plan gratuit).
3. Render demande quatre valeurs : `DATABASE_URL` (adresse interne de la base de Talent, avec `bms_team` comme nom de base à la fin), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (ceux de Talent) et `ADMIN_EMAILS`.
4. Dans la console Google Admin : un CNAME `team` vers l'adresse `onrender.com` du service, comme pour Talent.
5. Se connecter avec Google, puis lancer la reprise dans **Réglages › Reprise Factorial**.

## À venir

- Un mois en parallèle de Factorial, puis coupure.
