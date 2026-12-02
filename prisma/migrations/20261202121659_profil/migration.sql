-- AlterTable
ALTER TABLE "User" ADD COLUMN     "address" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "emergencyName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "emergencyPhone" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "phone" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "showBirthday" BOOLEAN NOT NULL DEFAULT false;
