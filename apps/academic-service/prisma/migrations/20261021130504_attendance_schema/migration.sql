-- CreateEnum
CREATE TYPE "AttendanceRecordStatus" AS ENUM ('PRESENT', 'ABSENT', 'EXEMPT', 'LEAVE');

-- CreateTable
CREATE TABLE "attendance_sessions" (
    "id" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "subGroupKey" TEXT NOT NULL,
    "lectureDate" DATE NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "markedByTeacherId" TEXT NOT NULL,
    "firstMarkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastEditedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_records" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceRecordStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_edits" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "oldStatus" "AttendanceRecordStatus",
    "newStatus" "AttendanceRecordStatus" NOT NULL,
    "changedBy" TEXT NOT NULL,
    "changedByRole" TEXT NOT NULL,
    "reason" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_edits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_policies" (
    "id" TEXT NOT NULL DEFAULT 'default-policy',
    "exemptExcludedFromTotal" BOOLEAN NOT NULL DEFAULT true,
    "leaveCountsAsPresent" BOOLEAN NOT NULL DEFAULT false,
    "minimumPercentage" DOUBLE PRECISION NOT NULL DEFAULT 75.0,
    "maxBackdateDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "attendance_sessions_lectureId_key" ON "attendance_sessions"("lectureId");

-- CreateIndex
CREATE INDEX "attendance_sessions_lectureDate_idx" ON "attendance_sessions"("lectureDate");

-- CreateIndex
CREATE INDEX "attendance_sessions_batchId_lectureDate_idx" ON "attendance_sessions"("batchId", "lectureDate");

-- CreateIndex
CREATE INDEX "attendance_sessions_markedByTeacherId_idx" ON "attendance_sessions"("markedByTeacherId");

-- CreateIndex
CREATE INDEX "attendance_records_studentId_idx" ON "attendance_records"("studentId");

-- CreateIndex
CREATE INDEX "attendance_records_sessionId_idx" ON "attendance_records"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_records_sessionId_studentId_key" ON "attendance_records"("sessionId", "studentId");

-- CreateIndex
CREATE INDEX "attendance_edits_sessionId_idx" ON "attendance_edits"("sessionId");

-- CreateIndex
CREATE INDEX "attendance_edits_studentId_idx" ON "attendance_edits"("studentId");

-- CreateIndex
CREATE INDEX "attendance_edits_changedAt_idx" ON "attendance_edits"("changedAt");

-- AddForeignKey
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "lectures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "attendance_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_edits" ADD CONSTRAINT "attendance_edits_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "attendance_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Trigger to enforce append-only attendance edit log (raises exception on UPDATE, DELETE, or TRUNCATE)
CREATE OR REPLACE FUNCTION prevent_attendance_edit_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Attendance edit log entries cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "attendance_edits_no_update_delete"
BEFORE UPDATE OR DELETE ON "attendance_edits"
FOR EACH ROW
EXECUTE FUNCTION prevent_attendance_edit_modification();

CREATE TRIGGER "attendance_edits_no_truncate"
BEFORE TRUNCATE ON "attendance_edits"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_attendance_edit_modification();

-- Seed default attendance policy row
INSERT INTO "attendance_policies" ("id", "exemptExcludedFromTotal", "leaveCountsAsPresent", "minimumPercentage", "maxBackdateDays", "createdAt", "updatedAt")
VALUES ('default-policy', true, false, 75.0, 30, NOW(), NOW())
ON CONFLICT ("id") DO NOTHING;
