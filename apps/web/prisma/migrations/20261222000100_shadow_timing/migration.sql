-- CreateTable
CREATE TABLE "ShadowDecision" (
    "snapshotId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "readyAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "ShadowDecision_pkey" PRIMARY KEY ("snapshotId")
);

-- CreateTable
CREATE TABLE "ShadowOutcome" (
    "snapshotId" TEXT NOT NULL,
    "firstJobAt" TIMESTAMP(3) NOT NULL,
    "conclusion" "WorkflowConclusion" NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "ShadowOutcome_pkey" PRIMARY KEY ("snapshotId")
);

-- AddForeignKey
ALTER TABLE "ShadowDecision" ADD CONSTRAINT "ShadowDecision_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "RiskAssessment"("snapshotId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowOutcome" ADD CONSTRAINT "ShadowOutcome_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "ShadowDecision"("snapshotId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TRIGGER protect_shadow_decision BEFORE UPDATE OR DELETE ON "ShadowDecision"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
CREATE TRIGGER protect_shadow_outcome BEFORE UPDATE OR DELETE ON "ShadowOutcome"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
