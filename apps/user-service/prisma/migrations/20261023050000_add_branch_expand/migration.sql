-- CreateEnum
CREATE TYPE "users"."BranchStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "users"."Branch" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "users"."BranchStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Branch_year_idx" ON "users"."Branch"("year");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_year_code_key" ON "users"."Branch"("year", "code");

-- AlterTable Batch: Add branchId and make departmentId nullable
ALTER TABLE "users"."Batch" ADD COLUMN "branchId" TEXT;
ALTER TABLE "users"."Batch" ALTER COLUMN "departmentId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Batch_branchId_idx" ON "users"."Batch"("branchId");

-- AddForeignKey
ALTER TABLE "users"."Batch" ADD CONSTRAINT "Batch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "users"."Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill branches from existing departments for academic years 1 to 4
INSERT INTO "users"."Branch" ("id", "year", "name", "code", "status", "createdAt", "updatedAt")
SELECT 
    gen_random_uuid()::text,
    y.year,
    d.name,
    d.code,
    'ACTIVE'::"users"."BranchStatus",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "users"."Department" d
CROSS JOIN (VALUES (1), (2), (3), (4)) AS y(year);

-- Backfill Batch.branchId from Batch.departmentId and Batch.year
UPDATE "users"."Batch" b
SET "branchId" = br.id
FROM "users"."Branch" br, "users"."Department" d
WHERE b."departmentId" = d.id
  AND br.code = d.code
  AND br.year = b.year;
