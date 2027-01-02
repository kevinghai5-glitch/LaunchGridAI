-- AlterTable
ALTER TABLE "BrokerCompany" ADD COLUMN     "people" TEXT[] DEFAULT ARRAY[]::TEXT[];
