-- Feature 1: manual income and expense tracking.
-- Manual entries are flagged so they can be edited/deleted without touching
-- wallet-driven transactions. Existing rows default to false (unchanged).

-- AlterTable
ALTER TABLE "txn" ADD COLUMN     "is_manual" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "txn_created_by_type_status_idx" ON "txn"("created_by", "type", "status");
