-- CreateEnum
CREATE TYPE "SecurityEventType" AS ENUM (
    'LOGIN_SUCCESS',
    'LOGIN_FAILURE',
    'ACCOUNT_LOCKOUT',
    'REFRESH_REUSE_DETECTED',
    'PASSWORD_CHANGED',
    'PASSWORD_RESET_REQUESTED',
    'PASSWORD_RESET_COMPLETED',
    'SESSION_REVOKED',
    'SESSIONS_REVOKED_ALL'
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL,
    "eventType" "SecurityEventType" NOT NULL,
    "userId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SecurityEvent_eventType_createdAt_idx" ON "SecurityEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_userId_createdAt_idx" ON "SecurityEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_createdAt_idx" ON "SecurityEvent"("createdAt");

-- Trigger to enforce append-only security events (raises exception on UPDATE, direct DELETE, or TRUNCATE)
CREATE OR REPLACE FUNCTION prevent_security_event_modification()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'Security event entries cannot be modified';
    ELSIF TG_OP = 'DELETE' THEN
        IF current_setting('xconnect.security_event_purge', true) != 'on' THEN
            RAISE EXCEPTION 'Security event entries cannot be deleted directly';
        END IF;
        RETURN OLD;
    ELSIF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'Security event entries cannot be truncated';
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "security_event_no_update_delete"
BEFORE UPDATE OR DELETE ON "SecurityEvent"
FOR EACH ROW
EXECUTE FUNCTION prevent_security_event_modification();

CREATE TRIGGER "security_event_no_truncate"
BEFORE TRUNCATE ON "SecurityEvent"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_security_event_modification();
