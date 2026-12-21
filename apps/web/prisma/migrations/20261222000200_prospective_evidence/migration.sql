-- CreateTable
CREATE TABLE "PullEvidence" (
    "deliveryId" UUID NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "githubId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "baseSha" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "coverage" TEXT NOT NULL,
    "totalFiles" INTEGER NOT NULL,
    "additions" INTEGER NOT NULL,
    "deletions" INTEGER NOT NULL,
    "tests" BOOLEAN,
    "ci" BOOLEAN,
    "config" BOOLEAN,
    "dependencies" BOOLEAN,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "PullEvidence_pkey" PRIMARY KEY ("deliveryId")
);

-- CreateTable
CREATE TABLE "WorkflowEvidence" (
    "repositoryId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "githubRunId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "headSha" TEXT NOT NULL,
    "conclusion" "WorkflowConclusion" NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "WorkflowEvidence_pkey" PRIMARY KEY ("repositoryId","githubRunId")
);

-- CreateIndex
CREATE INDEX "PullEvidence_repositoryId_githubId_headSha_recordedAt_idx" ON "PullEvidence"("repositoryId", "githubId", "headSha", "recordedAt");

-- CreateIndex
CREATE INDEX "WorkflowEvidence_history_idx" ON "WorkflowEvidence"("repositoryId", "installationId", "workflowId", "recordedAt");

-- AddForeignKey
ALTER TABLE "PullEvidence" ADD CONSTRAINT "PullEvidence_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvidence" ADD CONSTRAINT "WorkflowEvidence_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkflowEvidence" ADD CHECK (conclusion IN ('SUCCESS', 'FAILURE'));
ALTER TABLE "PullEvidence" ADD CHECK (coverage IN ('partial', 'complete')
    AND "totalFiles" >= 0 AND additions >= 0 AND deletions >= 0);
CREATE TRIGGER protect_pull_evidence BEFORE UPDATE OR DELETE ON "PullEvidence"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
CREATE TRIGGER protect_workflow_evidence BEFORE UPDATE OR DELETE ON "WorkflowEvidence"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
