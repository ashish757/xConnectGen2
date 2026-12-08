-- Sync updatedAt column defaults with Prisma schema (@updatedAt is managed by Prisma Client).
ALTER TABLE "users"."BatchGroup" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "users"."Branch" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "users"."student_sections" ALTER COLUMN "updatedAt" DROP DEFAULT;
