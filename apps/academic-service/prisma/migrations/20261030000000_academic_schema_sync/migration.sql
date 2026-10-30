-- CreateEnum
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'academic' AND t.typname = 'SubjectType') THEN
        CREATE TYPE "academic"."SubjectType" AS ENUM ('THEORY', 'LAB');
    END IF;
END $$;

-- AlterTable
ALTER TABLE "academic"."calendar_days" ADD COLUMN IF NOT EXISTS "batchGroupId" TEXT;
ALTER TABLE "academic"."calendar_days" ADD COLUMN IF NOT EXISTS "batchGroupName" TEXT;
CREATE INDEX IF NOT EXISTS "calendar_days_batchGroupId_idx" ON "academic"."calendar_days"("batchGroupId");

-- AlterTable
ALTER TABLE "academic"."lectures" ADD COLUMN IF NOT EXISTS "batchGroupId" TEXT;
ALTER TABLE "academic"."lectures" ADD COLUMN IF NOT EXISTS "batchGroupName" TEXT;
ALTER TABLE "academic"."lectures" ALTER COLUMN "batchGroup" DROP NOT NULL;
ALTER TABLE "academic"."lectures" ALTER COLUMN "sectionCode" TYPE VARCHAR(100);
CREATE INDEX IF NOT EXISTS "lectures_batchGroupId_idx" ON "academic"."lectures"("batchGroupId");

-- AlterTable
ALTER TABLE "academic"."subjects" ADD COLUMN IF NOT EXISTS "departmentCode" TEXT;
ALTER TABLE "academic"."subjects" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;
ALTER TABLE "academic"."subjects" ADD COLUMN IF NOT EXISTS "departmentName" TEXT;
ALTER TABLE "academic"."subjects" ADD COLUMN IF NOT EXISTS "type" "academic"."SubjectType" NOT NULL DEFAULT 'THEORY';

-- AlterTable
ALTER TABLE "academic"."timetable_slots" ALTER COLUMN "sectionCode" TYPE VARCHAR(100);

-- AlterTable
ALTER TABLE "academic"."timetables" ADD COLUMN IF NOT EXISTS "batchGroupId" TEXT;
ALTER TABLE "academic"."timetables" ADD COLUMN IF NOT EXISTS "batchGroupName" TEXT;
ALTER TABLE "academic"."timetables" ADD COLUMN IF NOT EXISTS "lunchAfterPeriod" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "academic"."timetables" ADD COLUMN IF NOT EXISTS "needsReview" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "academic"."timetables" ALTER COLUMN "batchGroup" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "timetables_batchGroupId_idx" ON "academic"."timetables"("batchGroupId");

-- Drop deprecated bell schedule tables
ALTER TABLE IF EXISTS "academic"."bell_periods" DROP CONSTRAINT IF EXISTS "bell_periods_scheduleId_fkey";
DROP TABLE IF EXISTS "academic"."bell_periods";
DROP TABLE IF EXISTS "academic"."bell_schedules";

-- CreateTable
CREATE TABLE IF NOT EXISTS "academic"."group_subjects" (
    "id" TEXT NOT NULL,
    "batchGroupId" TEXT NOT NULL,
    "batchGroupName" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_subjects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "group_subjects_batchGroupId_idx" ON "academic"."group_subjects"("batchGroupId");
CREATE INDEX IF NOT EXISTS "group_subjects_subjectId_idx" ON "academic"."group_subjects"("subjectId");
CREATE UNIQUE INDEX IF NOT EXISTS "group_subjects_batchGroupId_subjectId_key" ON "academic"."group_subjects"("batchGroupId", "subjectId");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'group_subjects_subjectId_fkey') THEN
        ALTER TABLE "academic"."group_subjects" ADD CONSTRAINT "group_subjects_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "academic"."subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
