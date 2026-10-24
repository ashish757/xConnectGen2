-- AlterTable
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "blockId" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "blockIndex" INTEGER;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "blockSize" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "lectures_blockId_idx" ON "lectures"("blockId");
