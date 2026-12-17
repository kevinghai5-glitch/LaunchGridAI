-- LinkedIn leads on the Outbound page: the runs, the people found (one row per
-- LinkedIn profile, ever) and the searches already done.
--
-- Additive only: three new tables with their indexes and foreign keys. Nothing
-- existing is altered, dropped or rewritten. Apply with `prisma migrate deploy`.

-- CreateTable
CREATE TABLE "LinkedinRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "niche" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "searches" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LinkedinRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedinLead" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "location" TEXT,
    "niche" TEXT NOT NULL,
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LinkedinLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedinSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "niche" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "variant" INTEGER NOT NULL,
    "found" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LinkedinSearch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LinkedinRun_userId_createdAt_idx" ON "LinkedinRun"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "LinkedinLead_userId_niche_runId_idx" ON "LinkedinLead"("userId", "niche", "runId");

-- CreateIndex
CREATE INDEX "LinkedinLead_runId_idx" ON "LinkedinLead"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "LinkedinLead_userId_handle_key" ON "LinkedinLead"("userId", "handle");

-- CreateIndex
CREATE UNIQUE INDEX "LinkedinSearch_userId_niche_locality_variant_key" ON "LinkedinSearch"("userId", "niche", "locality", "variant");

-- AddForeignKey
ALTER TABLE "LinkedinRun" ADD CONSTRAINT "LinkedinRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedinLead" ADD CONSTRAINT "LinkedinLead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedinLead" ADD CONSTRAINT "LinkedinLead_runId_fkey" FOREIGN KEY ("runId") REFERENCES "LinkedinRun"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedinSearch" ADD CONSTRAINT "LinkedinSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

