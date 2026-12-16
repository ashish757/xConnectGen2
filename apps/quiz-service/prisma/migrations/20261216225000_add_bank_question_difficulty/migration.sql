-- CreateEnum
CREATE TYPE "BankDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- AlterTable
ALTER TABLE "bank_questions" ADD COLUMN "difficulty" "BankDifficulty" NOT NULL DEFAULT 'MEDIUM';

-- CreateIndex
CREATE INDEX "bank_questions_collegeId_subjectCode_difficulty_isPrivate_idx" ON "bank_questions"("collegeId", "subjectCode", "difficulty", "isPrivate");
