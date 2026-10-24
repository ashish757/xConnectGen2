-- AlterTable
ALTER TABLE "users"."Teacher" ADD COLUMN IF NOT EXISTS "shortCode" VARCHAR(6);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Teacher_shortCode_lower_idx" ON "users"."Teacher" (LOWER("shortCode")) WHERE "shortCode" IS NOT NULL;
