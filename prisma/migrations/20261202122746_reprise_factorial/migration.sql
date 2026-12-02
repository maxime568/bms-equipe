/*
  Warnings:

  - You are about to drop the column `remindedAt` on the `LeaveRequest` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Credit" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'OUTIL';

-- AlterTable
ALTER TABLE "LeaveRequest" DROP COLUMN "remindedAt";
