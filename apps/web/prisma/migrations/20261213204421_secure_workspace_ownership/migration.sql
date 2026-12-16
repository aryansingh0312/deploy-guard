/*
  Warnings:

  - A unique constraint covering the columns `[personalOwnerId]` on the table `Workspace` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "personalOwnerId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_personalOwnerId_key" ON "Workspace"("personalOwnerId");

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_personalOwnerId_fkey" FOREIGN KEY ("personalOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill verified legacy personal workspace ownership.

UPDATE "Workspace" AS w
SET "personalOwnerId" = m."userId"
FROM "Membership" AS m
WHERE m."workspaceId" = w."id"
  AND m."role" = 'OWNER'
  AND w."slug" = CONCAT('personal-', m."userId")
  AND w."personalOwnerId" IS NULL;

