-- Broker: free email sources (finders, a mailbox check, the freight registry).
-- Additive only: new columns on BrokerCompany and one new table.
ALTER TABLE "BrokerCompany" ADD COLUMN "emailCheck" TEXT;
ALTER TABLE "BrokerCompany" ADD COLUMN "emailCheckBy" TEXT;
ALTER TABLE "BrokerCompany" ADD COLUMN "emailAsked" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BrokerCompany" ADD COLUMN "addressScanAt" TIMESTAMP(3);
ALTER TABLE "BrokerCompany" ADD COLUMN "usdot" TEXT;
ALTER TABLE "BrokerCompany" ADD COLUMN "mc" TEXT;
ALTER TABLE "BrokerCompany" ADD COLUMN "registryAt" TIMESTAMP(3);
ALTER TABLE "BrokerCompany" ADD COLUMN "registry" JSONB;

CREATE TABLE "BrokerLookup" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT,
    "service" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "charged" BOOLEAN NOT NULL,
    "answer" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrokerLookup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BrokerLookup_userId_service_subject_key" ON "BrokerLookup"("userId", "service", "subject");
CREATE INDEX "BrokerLookup_userId_service_createdAt_idx" ON "BrokerLookup"("userId", "service", "createdAt");

ALTER TABLE "BrokerLookup" ADD CONSTRAINT "BrokerLookup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
