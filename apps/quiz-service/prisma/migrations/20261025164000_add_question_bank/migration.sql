-- CreateTable
CREATE TABLE "bank_questions" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "subjectCode" VARCHAR(50) NOT NULL,
    "subjectName" VARCHAR(100) NOT NULL,
    "unit" INTEGER NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "authorTeacherId" TEXT NOT NULL,
    "authorName" VARCHAR(100) NOT NULL,
    "collegeId" VARCHAR(100) NOT NULL DEFAULT 'default',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bank_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_options" (
    "id" TEXT NOT NULL,
    "bankQuestionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bank_options_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bank_questions_collegeId_subjectCode_unit_isPrivate_idx" ON "bank_questions"("collegeId", "subjectCode", "unit", "isPrivate");

-- CreateIndex
CREATE INDEX "bank_questions_authorTeacherId_idx" ON "bank_questions"("authorTeacherId");

-- CreateIndex
CREATE UNIQUE INDEX "bank_options_bankQuestionId_position_key" ON "bank_options"("bankQuestionId", "position");

-- CreateIndex
CREATE INDEX "bank_options_bankQuestionId_idx" ON "bank_options"("bankQuestionId");

-- AddForeignKey
ALTER TABLE "bank_options" ADD CONSTRAINT "bank_options_bankQuestionId_fkey" FOREIGN KEY ("bankQuestionId") REFERENCES "bank_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Add check constraint for unit 1 to 5
ALTER TABLE "bank_questions" ADD CONSTRAINT "bank_questions_unit_check" CHECK ("unit" >= 1 AND "unit" <= 5);
