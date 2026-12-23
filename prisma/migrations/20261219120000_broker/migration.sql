-- Broker tab: the weekend referral list. The runs, the companies found (one
-- row per company and one per domain, ever) and every search paid for.
--
-- Additive only: three new tables with their indexes and foreign keys. Nothing
-- existing is altered, dropped or rewritten. Apply with `prisma migrate deploy`.

-- CreateTable
CREATE TABLE "BrokerRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "searches" INTEGER NOT NULL DEFAULT 0,
    "drops" JSONB,
    "note" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BrokerRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerCompany" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "band" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "country" TEXT NOT NULL,
    "founded" INTEGER,
    "industry" TEXT,
    "linkedinUrl" TEXT,
    "snippet" TEXT NOT NULL,
    "foundBy" TEXT NOT NULL,
    "siteSearchedAt" TIMESTAMP(3),
    "website" TEXT,
    "websiteHow" TEXT,
    "domain" TEXT,
    "scannedAt" TIMESTAMP(3),
    "pages" TEXT[],
    "emails" JSONB,
    "leaderName" TEXT,
    "leaderTitle" TEXT,
    "leaderSource" TEXT,
    "email" TEXT,
    "emailSource" TEXT,
    "emailKind" TEXT,
    "emailGuess" TEXT,
    "emailGuessWhy" TEXT,
    "emailSearchedAt" TIMESTAMP(3),
    "stack" JSONB,
    "hook" TEXT,
    "dropReason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BrokerCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "locality" TEXT,
    "variant" INTEGER,
    "companyId" TEXT,
    "results" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrokerSearch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrokerRun_userId_createdAt_idx" ON "BrokerRun"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BrokerCompany_userId_lane_runId_idx" ON "BrokerCompany"("userId", "lane", "runId");

-- CreateIndex
CREATE INDEX "BrokerCompany_runId_idx" ON "BrokerCompany"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerCompany_userId_nameKey_key" ON "BrokerCompany"("userId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerCompany_userId_domain_key" ON "BrokerCompany"("userId", "domain");

-- CreateIndex
CREATE INDEX "BrokerSearch_userId_kind_lane_idx" ON "BrokerSearch"("userId", "kind", "lane");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerSearch_userId_query_key" ON "BrokerSearch"("userId", "query");

-- AddForeignKey
ALTER TABLE "BrokerRun" ADD CONSTRAINT "BrokerRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerCompany" ADD CONSTRAINT "BrokerCompany_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerCompany" ADD CONSTRAINT "BrokerCompany_runId_fkey" FOREIGN KEY ("runId") REFERENCES "BrokerRun"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerSearch" ADD CONSTRAINT "BrokerSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
