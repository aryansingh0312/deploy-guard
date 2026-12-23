CREATE TABLE "Investigation" (
    "workflowRunId" TEXT NOT NULL REFERENCES "WorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "version" INTEGER NOT NULL CHECK ("version" > 0),
    "status" TEXT NOT NULL,
    "claimId" UUID,
    "expiresAt" TIMESTAMP(3),
    "evidence" JSONB,
    "report" JSONB,
    "providerStatus" TEXT,
    "fallbackReason" TEXT,
    "highlights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    PRIMARY KEY ("workflowRunId", "version"),
    CONSTRAINT "Investigation_lifecycle" CHECK (
        ("status" = 'RUNNING' AND "claimId" IS NOT NULL AND "expiresAt" IS NOT NULL AND "finishedAt" IS NULL)
        OR ("status" IN ('LIMITED', 'FAILED') AND "claimId" IS NULL AND "expiresAt" IS NULL AND "finishedAt" IS NOT NULL)
    ),
    CONSTRAINT "Investigation_payload" CHECK ((
        ("status" <> 'LIMITED' AND "evidence" IS NULL AND "report" IS NULL
            AND "providerStatus" IS NULL AND "fallbackReason" IS NULL AND cardinality("highlights") = 0)
        OR ("status" = 'LIMITED' AND jsonb_typeof("evidence") = 'object'
            AND jsonb_typeof("report") = 'object' AND "report"->'version' = to_jsonb("version")
            AND (
                ("providerStatus" = 'validated' AND "fallbackReason" IS NULL
                    AND cardinality("highlights") BETWEEN 1 AND 3
                    AND "highlights" <@ ARRAY['timeout','typescript_error','failed_tests','dependency_resolution','permission_denied'])
                OR ("providerStatus" = 'fallback' AND cardinality("highlights") = 0
                    AND "fallbackReason" IN ('disabled','insufficient_evidence','budget','timeout',
                                            'provider_error','invalid_output','abstained'))
            ))
    ) IS TRUE)
);
