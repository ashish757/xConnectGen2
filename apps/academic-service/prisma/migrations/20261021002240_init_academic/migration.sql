-- CreateEnum
CREATE TYPE "BatchGroup" AS ENUM ('GROUP_1', 'GROUP_2');

-- CreateTable
CREATE TABLE "subjects" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bell_schedules" (
    "id" TEXT NOT NULL,
    "batchGroup" "BatchGroup" NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bell_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bell_periods" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "lunchAfter" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bell_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_entries" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "changes" JSONB,

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subjects_code_key" ON "subjects"("code");

-- CreateIndex
CREATE UNIQUE INDEX "bell_schedules_batchGroup_key" ON "bell_schedules"("batchGroup");

-- CreateIndex
CREATE INDEX "bell_periods_scheduleId_idx" ON "bell_periods"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "bell_periods_scheduleId_periodNumber_key" ON "bell_periods"("scheduleId", "periodNumber");

-- CreateIndex
CREATE INDEX "audit_entries_occurredAt_idx" ON "audit_entries"("occurredAt");

-- CreateIndex
CREATE INDEX "audit_entries_actorId_idx" ON "audit_entries"("actorId");

-- CreateIndex
CREATE INDEX "audit_entries_entityType_entityId_idx" ON "audit_entries"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "bell_periods" ADD CONSTRAINT "bell_periods_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "bell_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Trigger to enforce append-only audit log (raises exception on UPDATE, DELETE, or TRUNCATE)
CREATE OR REPLACE FUNCTION prevent_audit_entry_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Audit log entries cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_entries_no_update_delete"
BEFORE UPDATE OR DELETE ON "audit_entries"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_entry_modification();

CREATE TRIGGER "audit_entries_no_truncate"
BEFORE TRUNCATE ON "audit_entries"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_entry_modification();

-- Bootstrap default bell schedules
INSERT INTO "bell_schedules" ("id", "batchGroup", "name", "createdAt", "updatedAt")
VALUES
    ('b5c678a1-1111-4000-8000-000000000001', 'GROUP_1', 'Group 1 Bell Schedule', NOW(), NOW()),
    ('b5c678a1-2222-4000-8000-000000000002', 'GROUP_2', 'Group 2 Bell Schedule', NOW(), NOW());

-- Bootstrap Group 1 periods (Lunch after P4: 12:20 - 13:10)
INSERT INTO "bell_periods" ("id", "scheduleId", "periodNumber", "startTime", "endTime", "lunchAfter", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 1, '08:50', '09:40', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 2, '09:40', '10:30', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 3, '10:40', '11:30', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 4, '11:30', '12:20', true, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 5, '13:10', '14:00', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 6, '14:00', '14:50', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 7, '14:50', '15:40', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-1111-4000-8000-000000000001', 8, '15:40', '16:30', false, NOW(), NOW());

-- Bootstrap Group 2 periods (Lunch after P5: 13:10 - 14:00)
INSERT INTO "bell_periods" ("id", "scheduleId", "periodNumber", "startTime", "endTime", "lunchAfter", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 1, '08:50', '09:40', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 2, '09:40', '10:30', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 3, '10:40', '11:30', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 4, '11:30', '12:20', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 5, '12:20', '13:10', true, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 6, '14:00', '14:50', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 7, '14:50', '15:40', false, NOW(), NOW()),
    (gen_random_uuid()::text, 'b5c678a1-2222-4000-8000-000000000002', 8, '15:40', '16:30', false, NOW(), NOW());

