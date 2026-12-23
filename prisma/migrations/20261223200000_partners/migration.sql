-- Instagram partners on the Outbound page: the runs, the accounts found (one
-- row per handle, ever), the searches already done and the two DM templates.
--
-- Additive only: four new tables with their indexes and foreign keys. Nothing
-- existing is altered, dropped or rewritten. Apply with `prisma migrate deploy`.

-- CreateTable
CREATE TABLE "PartnerRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "searches" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PartnerRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerLead" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT,
    "type" TEXT NOT NULL,
    "followers" INTEGER,
    "bio" TEXT NOT NULL,
    "website" TEXT,
    "foundBy" TEXT NOT NULL,
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PartnerLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "results" INTEGER NOT NULL,
    "found" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerTemplates" (
    "userId" TEXT NOT NULL,
    "first" TEXT NOT NULL,
    "followUp" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerTemplates_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "PartnerRun_userId_createdAt_idx" ON "PartnerRun"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PartnerLead_userId_type_runId_idx" ON "PartnerLead"("userId", "type", "runId");

-- CreateIndex
CREATE INDEX "PartnerLead_runId_idx" ON "PartnerLead"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerLead_userId_handle_key" ON "PartnerLead"("userId", "handle");

-- CreateIndex
CREATE INDEX "PartnerSearch_userId_createdAt_idx" ON "PartnerSearch"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerSearch_userId_query_page_key" ON "PartnerSearch"("userId", "query", "page");

-- AddForeignKey
ALTER TABLE "PartnerRun" ADD CONSTRAINT "PartnerRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLead" ADD CONSTRAINT "PartnerLead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLead" ADD CONSTRAINT "PartnerLead_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PartnerRun"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerSearch" ADD CONSTRAINT "PartnerSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerTemplates" ADD CONSTRAINT "PartnerTemplates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
