CREATE TABLE "Prediction" (
    "snapshotId" TEXT NOT NULL,
    "evaluationAttempt" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "modelVersion" TEXT,
    "threshold" DOUBLE PRECISION,
    "probability" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("snapshotId", "evaluationAttempt"),
    CONSTRAINT "Prediction_snapshotId_fkey" FOREIGN KEY ("snapshotId")
        REFERENCES "FeatureSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Prediction_attempt_check" CHECK ("evaluationAttempt" > 0),
    CONSTRAINT "Prediction_result_check" CHECK (
        ("status" = 'UNAVAILABLE' AND "reason" IN
            ('no_eligible_model', 'unsupported_schema', 'unsupported_attempt'))
        OR ("status" = 'ERROR' AND "reason" IN
            ('not_configured', 'invalid_config', 'invalid_snapshot', 'unauthorized',
             'timeout', 'unreachable', 'http_error', 'invalid_response'))
    ),
    -- A future live model requires an explicit migration and eligibility review.
    CONSTRAINT "Prediction_offline_check" CHECK (
        "modelVersion" IS NULL AND "threshold" IS NULL AND "probability" IS NULL
    )
);

CREATE TRIGGER protect_prediction BEFORE UPDATE OR DELETE ON "Prediction"
    FOR EACH ROW EXECUTE FUNCTION guard_pre_run_record();
