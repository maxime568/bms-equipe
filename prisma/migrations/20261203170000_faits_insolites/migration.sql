-- Faits insolites supplémentaires du profil, tous facultatifs.
ALTER TABLE "User" ADD COLUMN "funFilm" TEXT NOT NULL DEFAULT '',
ADD COLUMN "funMusic" TEXT NOT NULL DEFAULT '',
ADD COLUMN "funFact" TEXT NOT NULL DEFAULT '';
