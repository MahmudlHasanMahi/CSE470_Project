-- AlterTable
ALTER TABLE "txn" ADD COLUMN IF NOT EXISTS "payment_method" TEXT NOT NULL DEFAULT 'WALLET',
ADD COLUMN IF NOT EXISTS "receipt_path" TEXT,
ADD COLUMN IF NOT EXISTS "receipt_original_name" TEXT;

-- Backfill payment methods from the existing transaction shape.
UPDATE "txn" SET "payment_method" = 'BANK_TRANSFER'
WHERE "external_account_id" IS NOT NULL;

UPDATE "txn" SET "payment_method" = 'WALLET'
WHERE "source_wallet_id" IS NOT NULL
  AND "destination_wallet_id" IS NOT NULL;

UPDATE "txn" SET "payment_method" = 'CASH'
WHERE "source_wallet_id" IS NOT NULL
  AND "destination_wallet_id" IS NULL
  AND "external_account_id" IS NULL;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "txn_payment_method_idx" ON "txn"("payment_method");
