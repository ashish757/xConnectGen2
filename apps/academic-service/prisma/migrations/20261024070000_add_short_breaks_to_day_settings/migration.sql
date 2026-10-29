CREATE TABLE IF NOT EXISTS "day_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "firstLectureStart" TEXT NOT NULL DEFAULT '08:50',
    "lectureMinutes" INTEGER NOT NULL DEFAULT 50,
    "breakAfterPeriod" INTEGER NOT NULL DEFAULT 2,
    "breakMinutes" INTEGER NOT NULL DEFAULT 10,
    "lunchMinutes" INTEGER NOT NULL DEFAULT 50,
    "lecturesPerDay" INTEGER NOT NULL DEFAULT 8,
    "shortBreaks" JSONB NOT NULL DEFAULT '[{"afterPeriod": 2, "durationMinutes": 10, "label": "Short Break"}]'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "day_settings_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "day_settings" ADD COLUMN IF NOT EXISTS "shortBreaks" JSONB NOT NULL DEFAULT '[{"afterPeriod": 2, "durationMinutes": 10, "label": "Short Break"}]'::jsonb;

