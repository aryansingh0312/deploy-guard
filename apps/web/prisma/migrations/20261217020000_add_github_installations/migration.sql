BEGIN;

-- CreateEnum
CREATE TYPE "GitHubInstallationStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "GitHubAccountType" AS ENUM ('USER', 'ORGANIZATION');

-- AlterTable
ALTER TABLE "Repository" ADD COLUMN     "githubInstallationId" TEXT;

-- CreateTable
CREATE TABLE "GitHubInstallation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "accountLogin" TEXT NOT NULL,
    "accountType" "GitHubAccountType" NOT NULL,
    "status" "GitHubInstallationStatus" NOT NULL,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncErrorCode" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GitHubInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GitHubInstallation_installationId_key" ON "GitHubInstallation"("installationId");

-- CreateIndex
CREATE UNIQUE INDEX "GitHubInstallation_workspaceId_id_key" ON "GitHubInstallation"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "Repository_workspaceId_githubInstallationId_idx" ON "Repository"("workspaceId", "githubInstallationId");

-- AddForeignKey
ALTER TABLE "GitHubInstallation" ADD CONSTRAINT "GitHubInstallation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repository" ADD CONSTRAINT "Repository_workspaceId_githubInstallationId_fkey" FOREIGN KEY ("workspaceId", "githubInstallationId") REFERENCES "GitHubInstallation"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Store GitHub IDs as canonical decimal strings without rounding large IDs.
ALTER TABLE "GitHubInstallation"
    ADD CONSTRAINT "GitHubInstallation_external_ids_check"
    CHECK ("installationId" ~ '^[1-9][0-9]*$' AND "accountId" ~ '^[1-9][0-9]*$');

-- An upsert must never move a binding, even before repositories are attached.
CREATE FUNCTION prevent_github_installation_rebinding() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW."workspaceId", NEW."installationId", NEW."accountId")
        IS DISTINCT FROM (OLD."workspaceId", OLD."installationId", OLD."accountId") THEN
        RAISE EXCEPTION 'GitHub installation binding is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER github_installation_binding_guard
BEFORE UPDATE ON "GitHubInstallation"
FOR EACH ROW EXECUTE FUNCTION prevent_github_installation_rebinding();

COMMIT;
