-- The pipeline: where each lead stands and every note written about it, one
-- sheet per channel (LinkedIn, Instagram, Broker).
--
-- Additive only: two new tables with their indexes and foreign keys. Nothing
-- existing is altered, dropped or rewritten. Apply with `prisma migrate deploy`.

-- CreateTable
CREATE TABLE "PipelineEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "nextStep" TEXT NOT NULL,
    "dueOn" TEXT,
    "lastTouchAt" TIMESTAMP(3) NOT NULL,
    "via" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PipelineEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "oldStage" TEXT NOT NULL,
    "newStage" TEXT NOT NULL,
    "via" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PipelineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PipelineEntry_userId_channel_idx" ON "PipelineEntry"("userId", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineEntry_channel_leadId_key" ON "PipelineEntry"("channel", "leadId");

-- CreateIndex
CREATE INDEX "PipelineEvent_userId_channel_createdAt_idx" ON "PipelineEvent"("userId", "channel", "createdAt");

-- CreateIndex
CREATE INDEX "PipelineEvent_channel_leadId_createdAt_idx" ON "PipelineEvent"("channel", "leadId", "createdAt");

-- AddForeignKey
ALTER TABLE "PipelineEntry" ADD CONSTRAINT "PipelineEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineEvent" ADD CONSTRAINT "PipelineEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
