-- CreateEnum
CREATE TYPE "AttendanceRule" AS ENUM ('NONE', 'ENFORCED');

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "attendanceRule" "AttendanceRule" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "lectureDate" DATE,
ADD COLUMN     "lectureId" TEXT,
ADD COLUMN     "periodNumber" INTEGER,
ADD COLUMN     "subjectCode" VARCHAR(50),
ADD COLUMN     "subjectName" VARCHAR(100);

-- CreateIndex
CREATE INDEX "Quiz_lectureId_idx" ON "Quiz"("lectureId");
