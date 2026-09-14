-- Per-setter list splitting for the call queue export.
--
-- Five part-time setters each get their own weekly CSV, and no two of them may
-- ever be served the same business. Three additions, all nullable / additive,
-- every existing row stays valid:
--
--   Business.assignedTo / assignedAt — which setter's CSV a business was written
--     into. Set once at export, never changed, and excluded from every future
--     batch and from the daily generator regardless of what happens to the dial
--     status afterwards. This is the double-dial guard.
--   User.sdrAssignments — the roster (who dials which niche in which regions,
--     how many a week), one JSON list validated on read and write.
--   SdrProspect — the supply pool: every business Places can serve for a setter
--     niche, pulled once per (niche, metro) and split from here. Its own table
--     so twenty thousand pooled rows never reach the queue, CRM, search, or the
--     dashboard counts (see the schema comment).

ALTER TABLE "Business" ADD COLUMN "assignedTo" TEXT;
ALTER TABLE "Business" ADD COLUMN "assignedAt" TIMESTAMP(3);

ALTER TABLE "User" ADD COLUMN "sdrAssignments" JSONB;

CREATE TABLE "SdrProspect" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "niche" TEXT NOT NULL,
    "metro" TEXT NOT NULL,
    "googlePlaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT NOT NULL,
    "website" TEXT,
    "rating" DOUBLE PRECISION,
    "reviewCount" INTEGER,
    "mapsUrl" TEXT,
    "category" TEXT,
    "pulledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedTo" TEXT,
    "assignedAt" TIMESTAMP(3),

    CONSTRAINT "SdrProspect_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SdrProspect_userId_googlePlaceId_key" ON "SdrProspect"("userId", "googlePlaceId");
CREATE INDEX "SdrProspect_userId_niche_assignedTo_idx" ON "SdrProspect"("userId", "niche", "assignedTo");

ALTER TABLE "SdrProspect" ADD CONSTRAINT "SdrProspect_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
