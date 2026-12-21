ALTER TABLE "WebhookDelivery"
    ADD COLUMN "manualRetries" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "failureCode" VARCHAR(32);

CREATE INDEX "WebhookDelivery_status_updatedAt_idx" ON "WebhookDelivery"("status", "updatedAt");
