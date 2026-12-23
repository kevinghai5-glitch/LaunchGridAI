-- Broker: when the search for who runs a company was done. Additive only.
ALTER TABLE "BrokerCompany" ADD COLUMN "leaderSearchedAt" TIMESTAMP(3);
