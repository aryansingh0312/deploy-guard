-- AlterTable
ALTER TABLE "WebhookDelivery" ADD COLUMN     "pullAdditions" INTEGER,
ADD COLUMN     "pullBaseSha" TEXT,
ADD COLUMN     "pullDeletions" INTEGER,
ADD COLUMN     "pullFiles" INTEGER,
ADD COLUMN     "pullHeadSha" TEXT;

-- CreateTable
CREATE TABLE "FeatureSnapshot" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "githubRunId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "workflowId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "pullNumber" INTEGER,
    "pullBaseSha" TEXT,
    "pullHeadSha" TEXT,
    "cutoff" TIMESTAMP(3) NOT NULL,
    "requestDelivery" UUID NOT NULL,
    "evidenceDelivery" UUID,
    "schemaVersion" INTEGER NOT NULL,
    "coverage" TEXT NOT NULL,
    "filesChanged" INTEGER,
    "additions" INTEGER,
    "deletions" INTEGER,
    "churn" BIGINT,
    "tests" BOOLEAN,
    "ci" BOOLEAN,
    "config" BOOLEAN,
    "dependencies" BOOLEAN,
    "priorRuns" INTEGER,
    "failureRate" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeatureSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "snapshotId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL,
    "severity" TEXT NOT NULL,
    "findings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("snapshotId")
);

-- CreateIndex
CREATE INDEX "FeatureSnapshot_repositoryId_cutoff_idx" ON "FeatureSnapshot"("repositoryId", "cutoff");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureSnapshot_repositoryId_githubRunId_attempt_key" ON "FeatureSnapshot"("repositoryId", "githubRunId", "attempt");

-- CreateIndex
CREATE INDEX "WebhookDelivery_repositoryId_pullNumber_receivedAt_idx" ON "WebhookDelivery"("repositoryId", "pullNumber", "receivedAt");

-- AddForeignKey
ALTER TABLE "FeatureSnapshot" ADD CONSTRAINT "FeatureSnapshot_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskAssessment" ADD CONSTRAINT "RiskAssessment_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "FeatureSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FeatureSnapshot" ADD CHECK ("attempt" = 1 AND "trigger" IN ('push', 'pull_request')
    AND "coverage" IN ('complete', 'partial', 'unavailable'));
ALTER TABLE "RiskAssessment" ADD CHECK ("stage" = 'PRE_RUN'
    AND "severity" IN ('low', 'medium', 'unknown') AND jsonb_typeof("findings") = 'array');

-- Preserve repository lifecycle cascades while rejecting direct edits and deletes.
CREATE FUNCTION guard_pre_run_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Pre-run records are immutable';
END;
$$;

CREATE TRIGGER protect_snapshot BEFORE UPDATE OR DELETE ON "FeatureSnapshot"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
CREATE TRIGGER protect_assessment BEFORE UPDATE OR DELETE ON "RiskAssessment"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
