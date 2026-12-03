-- L'anniversaire (jour et mois, jamais l'année) est affiché aux collègues par défaut ; chacun peut le masquer dans son profil.
ALTER TABLE "User" ALTER COLUMN "showBirthday" SET DEFAULT true;
UPDATE "User" SET "showBirthday" = true;
