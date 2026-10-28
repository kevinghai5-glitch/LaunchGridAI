-- The Lead generator (Outscraper) — see src/lib/lead-gen.ts.
--
-- Four NEW tables, nothing else touched: every existing table, column and row
-- stays exactly as it is. Hand-written to match schema.prisma; apply with
-- `prisma migrate deploy` (the build does). Nothing here drops or rewrites data.
--
--   LeadPlace   the cache of every Maps place Outscraper returned, with every
--               enrichment paid for since, each with its own timestamp
--   LeadSearch  which (locality, skipPlaces) pages were searched — never paid twice
--   LeadRun     one Generate press: channel, target, progress, spend, the file
--   LeadExport  the ledger — unique (userId, channel, googlePlaceId): a place
--               exported in a channel never goes out again in that channel
--
-- Plain TEXT with the vocabulary in TypeScript, like every other string union
-- in this schema.

-- CreateTable
CREATE TABLE "LeadPlace" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "googlePlaceId" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "countryCode" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "domain" TEXT,
    "rating" DOUBLE PRECISION,
    "reviewCount" INTEGER,
    "businessStatus" TEXT,
    "timeZone" TEXT,
    "category" TEXT,
    "mapsUrl" TEXT,
    "facebookUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "phoneType" TEXT,
    "phoneTypeAt" TIMESTAMP(3),
    "contacts" JSONB,
    "contactsAt" TIMESTAMP(3),
    "emails" JSONB,
    "emailsAt" TIMESTAMP(3),
    "ownerName" TEXT,
    "ownerTitle" TEXT,
    "linkedinUrl" TEXT,
    "ownerSource" TEXT,
    "siteScan" JSONB,
    "siteScanAt" TIMESTAMP(3),

    CONSTRAINT "LeadPlace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "skip" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "records" INTEGER,
    "taskId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "lockedUntil" TIMESTAMP(3),
    "fileName" TEXT,
    "csv" TEXT,
    "rowCount" INTEGER,
    "batchNo" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "LeadRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadExport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "googlePlaceId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeadPlace_userId_googlePlaceId_key" ON "LeadPlace"("userId", "googlePlaceId");

-- CreateIndex
CREATE INDEX "LeadPlace_userId_reviewCount_idx" ON "LeadPlace"("userId", "reviewCount");

-- CreateIndex
CREATE UNIQUE INDEX "LeadSearch_userId_locality_skip_key" ON "LeadSearch"("userId", "locality", "skip");

-- CreateIndex
CREATE UNIQUE INDEX "LeadRun_userId_channel_batchNo_key" ON "LeadRun"("userId", "channel", "batchNo");

-- CreateIndex
CREATE INDEX "LeadRun_userId_channel_createdAt_idx" ON "LeadRun"("userId", "channel", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LeadExport_userId_channel_googlePlaceId_key" ON "LeadExport"("userId", "channel", "googlePlaceId");

-- CreateIndex
CREATE INDEX "LeadExport_runId_idx" ON "LeadExport"("runId");

-- AddForeignKey
ALTER TABLE "LeadPlace" ADD CONSTRAINT "LeadPlace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSearch" ADD CONSTRAINT "LeadSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadRun" ADD CONSTRAINT "LeadRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadExport" ADD CONSTRAINT "LeadExport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadExport" ADD CONSTRAINT "LeadExport_runId_fkey" FOREIGN KEY ("runId") REFERENCES "LeadRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
