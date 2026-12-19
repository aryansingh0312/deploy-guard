CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'STALE', 'CANCELLED');

CREATE TABLE "WebhookDelivery" (
    "deliveryId" UUID NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "pullNumber" INTEGER,
    "runAttempt" INTEGER,
    "githubUpdatedAt" TIMESTAMP(3),
    "bodyDigest" CHAR(64) NOT NULL,
    "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("deliveryId"),
    CONSTRAINT "WebhookDelivery_repositoryId_fkey" FOREIGN KEY ("repositoryId")
        REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "WebhookDelivery_repositoryId_status_receivedAt_idx"
    ON "WebhookDelivery"("repositoryId", "status", "receivedAt");
CREATE INDEX "WebhookDelivery_resource_version_idx"
    ON "WebhookDelivery"("repositoryId", "event", "resourceId", "runAttempt", "githubUpdatedAt");
