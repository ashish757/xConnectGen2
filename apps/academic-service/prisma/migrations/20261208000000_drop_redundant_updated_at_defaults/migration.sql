-- Sync updatedAt column defaults with Prisma schema (@updatedAt is managed by Prisma Client).
ALTER TABLE "academic"."day_settings" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "academic"."group_subjects" ALTER COLUMN "updatedAt" DROP DEFAULT;
