-- CreateEnum
CREATE TYPE "LectureStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CancelReason" AS ENUM ('HOLIDAY', 'ADMIN', 'SHORTENED_DAY', 'PATTERN_CHANGE');

-- CreateEnum
CREATE TYPE "LectureSource" AS ENUM ('TEMPLATE', 'OVERRIDE', 'EXTRA');

-- CreateTable
CREATE TABLE "lectures" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "batchGroup" "BatchGroup" NOT NULL,
    "subGroupKey" TEXT NOT NULL DEFAULT 'ALL',
    "subGroup" "SubGroup",
    "lectureDate" DATE NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "durationPeriods" INTEGER NOT NULL DEFAULT 1,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "teacherName" TEXT NOT NULL,
    "room" TEXT,
    "kind" "SlotKind" NOT NULL DEFAULT 'LECTURE',
    "status" "LectureStatus" NOT NULL DEFAULT 'SCHEDULED',
    "cancelReason" "CancelReason",
    "source" "LectureSource" NOT NULL DEFAULT 'TEMPLATE',
    "timetableId" TEXT,
    "slotId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lectures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lectures_batchId_lectureDate_idx" ON "lectures"("batchId", "lectureDate");

-- CreateIndex
CREATE INDEX "lectures_teacherId_lectureDate_idx" ON "lectures"("teacherId", "lectureDate");

-- CreateIndex
CREATE INDEX "lectures_status_idx" ON "lectures"("status");

-- CreateIndex
CREATE INDEX "lectures_timetableId_idx" ON "lectures"("timetableId");

-- CreateIndex
CREATE UNIQUE INDEX "lectures_batchId_lectureDate_periodNumber_subGroupKey_key" ON "lectures"("batchId", "lectureDate", "periodNumber", "subGroupKey");

-- Enable btree_gist extension for PostgreSQL exclusion constraint
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Exclusion constraint to prevent a teacher having two SCHEDULED lectures with overlapping time ranges
-- Half-open interval '[)' ensures adjacent (back-to-back) periods do not collide.
-- Partial predicate WHERE ("status" = 'SCHEDULED') ensures CANCELLED lectures do not block teachers.
ALTER TABLE "lectures"
ADD CONSTRAINT "no_overlapping_teacher_scheduled_lectures"
EXCLUDE USING gist (
  "teacherId" WITH =,
  tstzrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" = 'SCHEDULED');

