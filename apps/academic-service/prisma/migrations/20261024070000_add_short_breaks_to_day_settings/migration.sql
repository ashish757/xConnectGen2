-- AlterTable
ALTER TABLE "day_settings" ADD COLUMN IF NOT EXISTS "shortBreaks" JSONB NOT NULL DEFAULT '[{"afterPeriod": 2, "durationMinutes": 10, "label": "Short Break"}]'::jsonb;
