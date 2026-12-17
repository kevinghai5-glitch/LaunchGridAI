-- LinkedIn leads: how connected each person is, and soft delete so a list can be
-- cleared from the board without losing the row (which keeps "no repeats" true).
--
-- Additive only: four nullable columns. Nothing is dropped or rewritten. Apply
-- with `prisma migrate deploy`.

-- AlterTable
ALTER TABLE "LinkedinRun" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "LinkedinLead" ADD COLUMN "connections" INTEGER,
ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "followers" INTEGER;
