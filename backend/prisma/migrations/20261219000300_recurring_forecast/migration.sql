-- Feature 5: recurring income/expenses for cash-flow forecasting.
-- Extends the existing "recurring_payments" table (auto-pay feature) with
-- additive, defaulted columns so existing rows and endpoints keep working,
-- and links txn.recurring_payment_id to it.

-- AlterTable
ALTER TABLE "recurring_payments" ADD COLUMN     "category_id" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'expense';

-- Keep is_active in step with the existing status column for current rows.
UPDATE "recurring_payments" SET "is_active" = ("status" = 'ACTIVE');

-- txn.recurring_payment_id was a plain string until now; clear any value that
-- does not point at a real recurring payment so the foreign key can be added.
UPDATE "txn" SET "recurring_payment_id" = NULL
WHERE "recurring_payment_id" IS NOT NULL
  AND "recurring_payment_id" NOT IN (SELECT "id" FROM "recurring_payments");

-- CreateIndex
CREATE INDEX "txn_recurring_payment_id_idx" ON "txn"("recurring_payment_id");

-- CreateIndex
CREATE INDEX "recurring_payments_user_id_is_active_idx" ON "recurring_payments"("user_id", "is_active");

-- AddForeignKey
ALTER TABLE "txn" ADD CONSTRAINT "txn_recurring_payment_id_fkey" FOREIGN KEY ("recurring_payment_id") REFERENCES "recurring_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_payments" ADD CONSTRAINT "recurring_payments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
