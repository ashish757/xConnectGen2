-- AlterTable
ALTER TABLE "Question" ADD COLUMN "bankQuestionId" TEXT;

-- CreateIndex
CREATE INDEX "Question_bankQuestionId_idx" ON "Question"("bankQuestionId");

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_bankQuestionId_fkey" FOREIGN KEY ("bankQuestionId") REFERENCES "bank_questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
