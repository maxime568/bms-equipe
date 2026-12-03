-- Totems des valeurs BMS.
CREATE TABLE "Totem" (
    "id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "byId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "givenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Totem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Totem_value_givenAt_idx" ON "Totem"("value", "givenAt");
CREATE INDEX "Totem_toId_idx" ON "Totem"("toId");

ALTER TABLE "Totem" ADD CONSTRAINT "Totem_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Totem" ADD CONSTRAINT "Totem_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
