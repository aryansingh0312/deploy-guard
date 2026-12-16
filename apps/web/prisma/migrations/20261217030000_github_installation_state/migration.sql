BEGIN;

CREATE TABLE "GitHubInstallationState" (
    "sessionId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "stateHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GitHubInstallationState_pkey" PRIMARY KEY ("sessionId"),
    CONSTRAINT "GitHubInstallationState_sessionId_fkey" FOREIGN KEY ("sessionId")
        REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GitHubInstallationState_membershipId_fkey" FOREIGN KEY ("membershipId")
        REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GitHubInstallationState_stateHash_key" ON "GitHubInstallationState"("stateHash");
CREATE INDEX "GitHubInstallationState_membershipId_idx" ON "GitHubInstallationState"("membershipId");

COMMIT;
