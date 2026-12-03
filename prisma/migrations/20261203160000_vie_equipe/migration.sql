-- Vie d'équipe : mur de bravos et réponses « pour faire connaissance ».
ALTER TABLE "User" ADD COLUMN "funFood" TEXT NOT NULL DEFAULT '',
ADD COLUMN "funTalent" TEXT NOT NULL DEFAULT '',
ADD COLUMN "funPlace" TEXT NOT NULL DEFAULT '';

CREATE TABLE "Kudo" (
    "id" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Kudo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Kudo_createdAt_idx" ON "Kudo"("createdAt");
CREATE INDEX "Kudo_toId_idx" ON "Kudo"("toId");

ALTER TABLE "Kudo" ADD CONSTRAINT "Kudo_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Kudo" ADD CONSTRAINT "Kudo_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
