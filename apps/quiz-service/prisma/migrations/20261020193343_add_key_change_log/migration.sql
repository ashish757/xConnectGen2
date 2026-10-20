-- CreateTable
CREATE TABLE "KeyChangeLog" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "oldOptionId" TEXT NOT NULL,
    "newOptionId" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyChangeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KeyChangeLog_quizId_idx" ON "KeyChangeLog"("quizId");

-- CreateIndex
CREATE INDEX "KeyChangeLog_questionId_idx" ON "KeyChangeLog"("questionId");

-- AddForeignKey
ALTER TABLE "KeyChangeLog" ADD CONSTRAINT "KeyChangeLog_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyChangeLog" ADD CONSTRAINT "KeyChangeLog_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
