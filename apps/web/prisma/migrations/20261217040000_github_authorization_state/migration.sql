ALTER TABLE "GitHubInstallationState"
    ADD COLUMN "pendingInstallationId" TEXT,
    ADD COLUMN "codeVerifier" VARCHAR(43),
    ADD CONSTRAINT "GitHubInstallationState_phase_check" CHECK (
        ("pendingInstallationId" IS NULL AND "codeVerifier" IS NULL)
        OR ("pendingInstallationId" IS NOT NULL AND "codeVerifier" IS NOT NULL
            AND "pendingInstallationId" ~ '^[1-9][0-9]*$'
            AND "codeVerifier" ~ '^[A-Za-z0-9_-]{43}$')
    );
