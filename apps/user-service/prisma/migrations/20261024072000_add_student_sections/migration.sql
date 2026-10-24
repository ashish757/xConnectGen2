-- CreateTable
CREATE TABLE "users"."student_sections" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "partition" VARCHAR(20) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_sections_studentId_partition_key" ON "users"."student_sections"("studentId", "partition");

-- CreateIndex
CREATE INDEX "student_sections_studentId_idx" ON "users"."student_sections"("studentId");

-- CreateIndex
CREATE INDEX "student_sections_partition_code_idx" ON "users"."student_sections"("partition", "code");

-- AddForeignKey
ALTER TABLE "users"."student_sections" ADD CONSTRAINT "student_sections_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"."Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill from existing Student.subGroup into partition LAB
INSERT INTO "users"."student_sections" ("id", "studentId", "partition", "code", "createdAt", "updatedAt")
SELECT
    gen_random_uuid()::text,
    "id",
    'LAB',
    "subGroup"::text,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "users"."Student"
WHERE "subGroup" IS NOT NULL
ON CONFLICT ("studentId", "partition") DO NOTHING;
