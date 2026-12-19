-- Local updatedAt records database writes and cannot version GitHub events.
ALTER TABLE "PullRequest" ADD COLUMN "githubUpdatedAt" TIMESTAMP(3);
ALTER TABLE "WorkflowRun" ADD COLUMN "githubUpdatedAt" TIMESTAMP(3);
