-- The Lead generator's ledger also records the address each EMAIL row went to,
-- so one address is never sent twice: several Google listings often share one
-- website, and so one set of addresses (see leadKey in src/lib/lead-gen.ts).
--
-- Additive only: one nullable column and one unique index on LeadExport (made
-- by 20261028120000). Nothing is dropped or rewritten; existing rows keep a
-- NULL address, and NULLs never collide in a Postgres unique index, so calls
-- and LinkedIn rows are unaffected. Hand-written to match schema.prisma; apply
-- with `prisma migrate deploy`.

-- AlterTable
ALTER TABLE "LeadExport" ADD COLUMN "email" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "LeadExport_userId_channel_email_key" ON "LeadExport"("userId", "channel", "email");
