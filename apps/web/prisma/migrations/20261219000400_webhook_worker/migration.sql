-- Installation events can arrive with no linked repository.
ALTER TABLE "WebhookDelivery"
    ALTER COLUMN "repositoryId" DROP NOT NULL,
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD CONSTRAINT "WebhookDelivery_installationId_fkey" FOREIGN KEY ("installationId")
        REFERENCES "GitHubInstallation"("installationId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "WebhookDelivery_status_availableAt_idx" ON "WebhookDelivery"("status", "availableAt");
CREATE INDEX "WebhookDelivery_installationId_status_idx" ON "WebhookDelivery"("installationId", "status");
