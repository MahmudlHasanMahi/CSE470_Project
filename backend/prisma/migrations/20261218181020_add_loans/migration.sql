-- Enums LedgerDirection, LedgerSource, RecurringFrequency and RecurringStatus
-- are created by the init migration.

-- CreateTable
CREATE TABLE "loan" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "wallet_id" TEXT,
    "lender_name" TEXT NOT NULL,
    "lender_type" TEXT NOT NULL,
    "loan_type" TEXT NOT NULL,
    "principal" DECIMAL(14,2) NOT NULL,
    "annual_interest_rate" DECIMAL(6,3) NOT NULL,
    "term_months" INTEGER NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "due_day" INTEGER NOT NULL,
    "monthly_payment" DECIMAL(14,2) NOT NULL,
    "remaining_principal" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "disbursement_txn_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loan_installment" (
    "id" TEXT NOT NULL,
    "loan_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "principal_due" DECIMAL(14,2) NOT NULL,
    "interest_due" DECIMAL(14,2) NOT NULL,
    "amount_due" DECIMAL(14,2) NOT NULL,
    "amount_paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paid_at" TIMESTAMP(3),
    "payment_txn_id" TEXT,

    CONSTRAINT "loan_installment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loan_payment" (
    "id" TEXT NOT NULL,
    "loan_id" TEXT NOT NULL,
    "installment_id" TEXT NOT NULL,
    "wallet_id" TEXT NOT NULL,
    "txn_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loan_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loan_document" (
    "id" TEXT NOT NULL,
    "loan_id" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "stored_path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loan_document_pkey" PRIMARY KEY ("id")
);

-- import_batches, ledger_entries and recurring_payments already exist
-- from the init migration.

-- CreateIndex
CREATE INDEX "loan_user_id_status_idx" ON "loan"("user_id", "status");

-- CreateIndex
CREATE INDEX "loan_installment_loan_id_status_due_date_idx" ON "loan_installment"("loan_id", "status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "loan_installment_loan_id_number_key" ON "loan_installment"("loan_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "loan_payment_txn_id_key" ON "loan_payment"("txn_id");

-- CreateIndex
CREATE INDEX "loan_payment_loan_id_paid_at_idx" ON "loan_payment"("loan_id", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "loan_payment_installment_id_key" ON "loan_payment"("installment_id");

-- CreateIndex
CREATE INDEX "loan_document_loan_id_idx" ON "loan_document"("loan_id");

-- AddForeignKey
ALTER TABLE "loan" ADD CONSTRAINT "loan_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan" ADD CONSTRAINT "loan_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_installment" ADD CONSTRAINT "loan_installment_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_payment" ADD CONSTRAINT "loan_payment_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_payment" ADD CONSTRAINT "loan_payment_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "loan_installment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_payment" ADD CONSTRAINT "loan_payment_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_payment" ADD CONSTRAINT "loan_payment_txn_id_fkey" FOREIGN KEY ("txn_id") REFERENCES "txn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_document" ADD CONSTRAINT "loan_document_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
