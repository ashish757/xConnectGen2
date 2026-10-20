-- CreateTable
CREATE TABLE "AuditEntry" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "changes" JSONB,

    CONSTRAINT "AuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditEntry_occurredAt_idx" ON "AuditEntry"("occurredAt");

-- CreateIndex
CREATE INDEX "AuditEntry_actorId_idx" ON "AuditEntry"("actorId");

-- CreateIndex
CREATE INDEX "AuditEntry_entityType_entityId_idx" ON "AuditEntry"("entityType", "entityId");

-- Trigger to enforce append-only audit log (raises exception on UPDATE, DELETE, or TRUNCATE)
CREATE OR REPLACE FUNCTION prevent_audit_entry_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Audit log entries cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_entry_no_update_delete"
BEFORE UPDATE OR DELETE ON "AuditEntry"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_entry_modification();

CREATE TRIGGER "audit_entry_no_truncate"
BEFORE TRUNCATE ON "AuditEntry"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_entry_modification();
