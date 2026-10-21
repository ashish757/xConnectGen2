-- CreateEnum
CREATE TYPE "users"."BatchGroup" AS ENUM ('GROUP_1', 'GROUP_2');

-- AlterTable
ALTER TABLE "users"."Batch"
  ALTER COLUMN "batchGroup" TYPE "users"."BatchGroup"
  USING (
    CASE
      WHEN "batchGroup" = 'GROUP_1' THEN 'GROUP_1'::"users"."BatchGroup"
      WHEN "batchGroup" = 'GROUP_2' THEN 'GROUP_2'::"users"."BatchGroup"
      ELSE NULL
    END
  );
