-- Keep what each search found, so a paid search is never sent again or lost.
ALTER TABLE "BrokerSearch" ADD COLUMN "found" JSONB;
