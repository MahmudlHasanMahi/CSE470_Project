-- AlterTable
ALTER TABLE "txn" ADD COLUMN     "approver_id" TEXT,
ADD COLUMN     "approval_reason" TEXT,
ADD COLUMN     "approved_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "txn_approver_id_status_idx" ON "txn"("approver_id", "status");

-- AddForeignKey
ALTER TABLE "txn" ADD CONSTRAINT "txn_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
