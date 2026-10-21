-- CreateEnum
CREATE TYPE "CalendarDayType" AS ENUM ('HOLIDAY', 'NO_CLASSES', 'SHORTENED');

-- CreateEnum
CREATE TYPE "CalendarDayScopeKind" AS ENUM ('ALL', 'BATCH_GROUP', 'BATCHES');

-- CreateTable
CREATE TABLE "calendar_days" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "CalendarDayType" NOT NULL,
    "scopeKind" "CalendarDayScopeKind" NOT NULL,
    "batchGroup" "BatchGroup",
    "batchIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "shortenedAfterPeriod" INTEGER,
    "reason" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendar_days_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calendar_days_date_idx" ON "calendar_days"("date");

-- CreateIndex
CREATE INDEX "calendar_days_scopeKind_idx" ON "calendar_days"("scopeKind");
