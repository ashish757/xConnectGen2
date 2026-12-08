-- CreateEnum
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'BatchGroup' AND t.typtype = 'e')
       AND NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'BatchGroup_old') THEN
        ALTER TYPE "users"."BatchGroup" RENAME TO "BatchGroup_old";
    ELSIF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'BatchGroup_old') THEN
        CREATE TYPE "users"."BatchGroup_old" AS ENUM ('GROUP_1', 'GROUP_2');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'DepartmentStatus') THEN
        CREATE TYPE "users"."DepartmentStatus" AS ENUM ('ACTIVE', 'INACTIVE');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'ClusterStatus') THEN
        CREATE TYPE "users"."ClusterStatus" AS ENUM ('ACTIVE', 'INACTIVE');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'users' AND t.typname = 'BatchGroupStatus') THEN
        CREATE TYPE "users"."BatchGroupStatus" AS ENUM ('ACTIVE', 'INACTIVE');
    END IF;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "users"."BatchGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "branchId" TEXT,
    "status" "users"."BatchGroupStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BatchGroup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BatchGroup_branchId_idx" ON "users"."BatchGroup"("branchId");
CREATE UNIQUE INDEX IF NOT EXISTS "BatchGroup_branchId_name_key" ON "users"."BatchGroup"("branchId", "name");

-- AlterTable
ALTER TABLE "users"."Batch" ADD COLUMN IF NOT EXISTS "batchGroupId" TEXT;
CREATE INDEX IF NOT EXISTS "Batch_batchGroupId_idx" ON "users"."Batch"("batchGroupId");

-- AlterTable
ALTER TABLE "users"."Branch" DROP COLUMN IF EXISTS "year";
ALTER TABLE "users"."Branch" ADD COLUMN IF NOT EXISTS "homeDepartmentId" TEXT;
DROP INDEX IF EXISTS "users"."Branch_year_code_key";
DROP INDEX IF EXISTS "users"."Branch_year_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "Branch_code_key" ON "users"."Branch"("code");

-- AlterTable
ALTER TABLE "users"."Cluster" ADD COLUMN IF NOT EXISTS "status" "users"."ClusterStatus" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "users"."Department" ADD COLUMN IF NOT EXISTS "status" "users"."DepartmentStatus" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "users"."Teacher" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Teacher_shortCode_key" ON "users"."Teacher"("shortCode");
CREATE INDEX IF NOT EXISTS "Teacher_departmentId_idx" ON "users"."Teacher"("departmentId");

-- AlterTable
ALTER TABLE "users"."Batch" DROP CONSTRAINT IF EXISTS "Batch_departmentId_fkey";
ALTER TABLE "users"."Batch" ADD CONSTRAINT "Batch_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "users"."Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Branch_homeDepartmentId_fkey') THEN
        ALTER TABLE "users"."Branch" ADD CONSTRAINT "Branch_homeDepartmentId_fkey" FOREIGN KEY ("homeDepartmentId") REFERENCES "users"."Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BatchGroup_branchId_fkey') THEN
        ALTER TABLE "users"."BatchGroup" ADD CONSTRAINT "BatchGroup_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "users"."Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Batch_batchGroupId_fkey') THEN
        ALTER TABLE "users"."Batch" ADD CONSTRAINT "Batch_batchGroupId_fkey" FOREIGN KEY ("batchGroupId") REFERENCES "users"."BatchGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Teacher_departmentId_fkey') THEN
        ALTER TABLE "users"."Teacher" ADD CONSTRAINT "Teacher_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "users"."Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
