-- The SDR pool moves from Google Places to Outscraper.
--
-- Three additions to SdrProspect, all nullable, every existing row stays valid:
--
--   phoneType  — what Outscraper's Phone Enricher says the number is: "mobile",
--     "landline", "voip", or "unknown" (not enriched / not classified). Batches
--     are dealt mobile first, then unknown, voip, landline. Rows pulled from
--     Places before this carry NULL and sort as unknown.
--   reviewBand — "5-24" | "25-74" | "75+" (crm.ts reviewBand), written with the
--     review count it is derived from and never edited apart from it.
--   locality   — the rotation locality the row was searched under ("Toronto, ON"),
--     which can differ from the metro Google files it under ("Mississauga, ON").
--     A locality counts as pulled once a row carries it. Rows pulled from Places
--     carry NULL: their metro already is the locality searched.
--
-- Plain TEXT with the vocabulary in TypeScript, like every other string union
-- in this schema.

ALTER TABLE "SdrProspect" ADD COLUMN "phoneType" TEXT;
ALTER TABLE "SdrProspect" ADD COLUMN "reviewBand" TEXT;
ALTER TABLE "SdrProspect" ADD COLUMN "locality" TEXT;
