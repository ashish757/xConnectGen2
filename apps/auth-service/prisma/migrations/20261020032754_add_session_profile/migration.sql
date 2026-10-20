-- CreateEnum
CREATE TYPE "SessionProfile" AS ENUM ('default', 'admin');

-- AlterTable
ALTER TABLE "RefreshSession" ADD COLUMN     "profile" "SessionProfile" NOT NULL DEFAULT 'default';
