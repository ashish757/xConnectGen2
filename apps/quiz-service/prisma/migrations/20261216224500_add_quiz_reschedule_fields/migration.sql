-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN "parentQuizId" TEXT,
ADD COLUMN "eligibleStudentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "Quiz_parentQuizId_idx" ON "Quiz"("parentQuizId");
