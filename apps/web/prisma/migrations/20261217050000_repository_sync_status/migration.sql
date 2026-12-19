-- Installing the app or saving repository metadata is not a history sync.
ALTER TABLE "Repository"
    ADD COLUMN "pullRequestsSyncedAt" TIMESTAMP(3),
    ADD COLUMN "workflowRunsSyncedAt" TIMESTAMP(3),
    ADD COLUMN "lastSyncFailedAt" TIMESTAMP(3);
