-- AlterTable
ALTER TABLE "Option" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "showImmediateResult" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shuffleOptions" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shuffleQuestions" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "bank_options" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "bank_questions" ADD COLUMN     "imageUrl" TEXT;
