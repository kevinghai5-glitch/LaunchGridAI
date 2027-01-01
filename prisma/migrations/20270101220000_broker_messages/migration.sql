-- Broker messages: the texts one click writes to an owner, per user, and the
-- two inboxes the emails go from in turns.
--
-- Additive only: one new table, and one empty column that says which inbox an
-- email was opened in. Nothing existing is altered, dropped or rewritten.
-- Apply with `prisma migrate deploy`.

-- AlterTable
ALTER TABLE "PipelineEvent" ADD COLUMN "sentFrom" TEXT;

-- CreateTable
CREATE TABLE "BrokerMessages" (
    "userId" TEXT NOT NULL,
    "itSubject" TEXT NOT NULL,
    "itEmail" TEXT NOT NULL,
    "itAccepted" TEXT NOT NULL,
    "itDay7" TEXT NOT NULL,
    "freightSubject" TEXT NOT NULL,
    "freightEmail" TEXT NOT NULL,
    "footer" TEXT NOT NULL,
    "inboxA" TEXT NOT NULL,
    "inboxB" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerMessages_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "BrokerMessages" ADD CONSTRAINT "BrokerMessages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
