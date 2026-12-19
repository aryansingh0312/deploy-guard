CREATE TYPE "SyncStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'INTERRUPTED');

CREATE TABLE "RepositorySyncJob" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "retryAt" TIMESTAMP(3),
    "retries" INTEGER NOT NULL DEFAULT 0,
    "pullsRead" INTEGER,
    "runsRead" INTEGER,
    CONSTRAINT "RepositorySyncJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RepositorySyncJob_repositoryId_fkey" FOREIGN KEY ("repositoryId")
        REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RepositorySyncJob_repositoryId_createdAt_idx" ON "RepositorySyncJob"("repositoryId", "createdAt");
