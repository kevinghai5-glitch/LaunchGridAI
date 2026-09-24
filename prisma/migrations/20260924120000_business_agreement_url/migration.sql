-- Per-client agreement link for the offer page.
--
-- One addition, nullable, every existing row stays valid:
--
--   Business.agreementUrl — the "Sign the agreement" link on this client's
--     offer page, so a client can be sent a contract with his name on it rather
--     than the blank template every client got from NEXT_PUBLIC_AGREEMENT_URL.
--     NULL = no link of his own, and the page falls back to the env default
--     (and, with neither set, hides the button). The intake route stores only a
--     trimmed https:// URL or NULL — never an empty string.

ALTER TABLE "Business" ADD COLUMN "agreementUrl" TEXT;
