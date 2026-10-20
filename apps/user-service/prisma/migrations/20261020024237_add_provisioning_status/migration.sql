-- CreateEnum
CREATE TYPE "ProvisioningStatus" AS ENUM ('PENDING', 'PROVISIONED');

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "provisioningStatus" "ProvisioningStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "provisioningStatus" "ProvisioningStatus" NOT NULL DEFAULT 'PENDING';
