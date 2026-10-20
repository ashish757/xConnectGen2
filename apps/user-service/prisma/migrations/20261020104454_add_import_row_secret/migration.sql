-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "credentialsRetrievedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ImportRow" ADD COLUMN     "secret" TEXT;
