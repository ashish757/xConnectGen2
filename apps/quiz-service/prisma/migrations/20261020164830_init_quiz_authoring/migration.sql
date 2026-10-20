-- CreateEnum
CREATE TYPE "QuizStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SubGroup" AS ENUM ('G1', 'G2');

-- CreateTable
CREATE TABLE "Quiz" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "ownerTeacherId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "batchYear" INTEGER NOT NULL,
    "subGroup" "SubGroup",
    "startsAt" TIMESTAMPTZ NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "status" "QuizStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,
    "cancelReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Quiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Option" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Option_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Quiz_ownerTeacherId_createdAt_idx" ON "Quiz"("ownerTeacherId", "createdAt");

-- CreateIndex
CREATE INDEX "Quiz_batchId_startsAt_idx" ON "Quiz"("batchId", "startsAt");

-- CreateIndex
CREATE INDEX "Quiz_status_idx" ON "Quiz"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Question_quizId_position_key" ON "Question"("quizId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Option_questionId_position_key" ON "Option"("questionId", "position");

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Option" ADD CONSTRAINT "Option_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Custom raw SQL constraints & indexes

-- 1. CHECK constraint: Quiz durationMinutes must be between 1 and 300 minutes (inclusive)
ALTER TABLE "Quiz" ADD CONSTRAINT "quiz_duration_minutes_check" CHECK ("durationMinutes" >= 1 AND "durationMinutes" <= 300);

-- 2. CHECK constraint: Option position must be between 1 and 4 (inclusive)
ALTER TABLE "Option" ADD CONSTRAINT "option_position_check" CHECK ("position" >= 1 AND "position" <= 4);

-- 3. Partial unique index: at most one option per question can have isCorrect = true
CREATE UNIQUE INDEX "option_question_one_correct_idx" ON "Option"("questionId") WHERE ("isCorrect" = true);

-- 4. CHECK constraint: Question position must start at 1 or greater
ALTER TABLE "Question" ADD CONSTRAINT "question_position_check" CHECK ("position" >= 1);

