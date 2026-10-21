-- CreateEnum
CREATE TYPE "QuizAttendanceState" AS ENUM ('NOT_APPLICABLE', 'UNMARKED', 'MARKED', 'FINAL');

-- CreateEnum
CREATE TYPE "AttendanceCheckStatus" AS ENUM ('CHECKED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "VoidReason" AS ENUM ('ATTENDANCE');

-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN     "attendanceCheck" "AttendanceCheckStatus",
ADD COLUMN     "countedScore" INTEGER,
ADD COLUMN     "voidReason" "VoidReason";

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "attendanceState" "QuizAttendanceState" NOT NULL DEFAULT 'NOT_APPLICABLE';

-- CreateIndex
CREATE INDEX "Quiz_attendanceRule_attendanceState_idx" ON "Quiz"("attendanceRule", "attendanceState");
