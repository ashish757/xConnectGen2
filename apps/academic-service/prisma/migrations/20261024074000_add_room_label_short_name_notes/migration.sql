-- AlterTable
ALTER TABLE "academic"."subjects"
  ADD COLUMN IF NOT EXISTS "shortName" VARCHAR(12);

-- AlterTable
ALTER TABLE "academic"."timetables"
  ADD COLUMN IF NOT EXISTS "notes" VARCHAR(500);

-- AlterTable
ALTER TABLE "academic"."timetable_slots"
  ADD COLUMN IF NOT EXISTS "roomLabel" VARCHAR(20);

-- AlterTable
ALTER TABLE "academic"."lectures"
  ADD COLUMN IF NOT EXISTS "roomLabel" VARCHAR(20);

-- AlterTable
ALTER TABLE "academic"."import_jobs"
  ADD COLUMN IF NOT EXISTS "metadata" JSONB DEFAULT '{}';

-- Backfill roomLabel from room
UPDATE "academic"."timetable_slots"
SET "roomLabel" = "room"
WHERE "roomLabel" IS NULL AND "room" IS NOT NULL;

UPDATE "academic"."lectures"
SET "roomLabel" = "room"
WHERE "roomLabel" IS NULL AND "room" IS NOT NULL;
