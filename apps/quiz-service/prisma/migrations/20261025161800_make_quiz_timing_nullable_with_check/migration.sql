-- AlterTable: Add endsAt and make startsAt, durationMinutes nullable
ALTER TABLE "Quiz" ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMPTZ;

-- Backfill endsAt for existing records
UPDATE "Quiz"
SET "endsAt" = "startsAt" + ("durationMinutes" * INTERVAL '1 minute')
WHERE "startsAt" IS NOT NULL AND "durationMinutes" IS NOT NULL AND "endsAt" IS NULL;

-- AlterTable: Make startsAt and durationMinutes nullable
ALTER TABLE "Quiz" ALTER COLUMN "startsAt" DROP NOT NULL;
ALTER TABLE "Quiz" ALTER COLUMN "durationMinutes" DROP NOT NULL;

-- Check constraint: non-draft quizzes must have startsAt, durationMinutes, and endsAt
ALTER TABLE "Quiz" ADD CONSTRAINT "quiz_scheduled_timing_check"
  CHECK ("status" = 'DRAFT' OR ("startsAt" IS NOT NULL AND "durationMinutes" IS NOT NULL AND "endsAt" IS NOT NULL));
