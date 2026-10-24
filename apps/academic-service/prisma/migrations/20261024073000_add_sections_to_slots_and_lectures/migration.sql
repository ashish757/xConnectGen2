-- AlterTable
ALTER TABLE "academic"."timetable_slots"
  ADD COLUMN IF NOT EXISTS "sectionPartition" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "sectionCode" VARCHAR(20);

-- AlterTable
ALTER TABLE "academic"."lectures"
  ADD COLUMN IF NOT EXISTS "sectionPartition" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "sectionCode" VARCHAR(20);

-- Backfill existing G1 and G2 to LAB partition and sectionCode
UPDATE "academic"."timetable_slots"
SET "sectionPartition" = 'LAB', "sectionCode" = "subGroupKey", "subGroupKey" = 'LAB:' || "subGroupKey"
WHERE "subGroupKey" IN ('G1', 'G2');

UPDATE "academic"."lectures"
SET "sectionPartition" = 'LAB', "sectionCode" = "subGroupKey", "subGroupKey" = 'LAB:' || "subGroupKey"
WHERE "subGroupKey" IN ('G1', 'G2');
