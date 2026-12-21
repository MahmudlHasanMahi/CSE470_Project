-- CreateTable
CREATE TABLE "shared_expense" (
    "id" TEXT NOT NULL,
    "paid_by_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "split_method" TEXT NOT NULL,
    "expense_date" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "iou_entry" (
    "id" TEXT NOT NULL,
    "creditor_id" TEXT NOT NULL,
    "debtor_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "kind" TEXT NOT NULL,
    "shared_expense_id" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "iou_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "iou_settlement" (
    "id" TEXT NOT NULL,
    "from_user_id" TEXT NOT NULL,
    "to_user_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" TEXT NOT NULL,
    "txn_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "iou_settlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shared_expense_paid_by_id_expense_date_idx" ON "shared_expense"("paid_by_id", "expense_date");

-- CreateIndex
CREATE INDEX "iou_entry_creditor_id_idx" ON "iou_entry"("creditor_id");

-- CreateIndex
CREATE INDEX "iou_entry_debtor_id_idx" ON "iou_entry"("debtor_id");

-- CreateIndex
CREATE INDEX "iou_entry_shared_expense_id_idx" ON "iou_entry"("shared_expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "iou_settlement_txn_id_key" ON "iou_settlement"("txn_id");

-- CreateIndex
CREATE INDEX "iou_settlement_from_user_id_idx" ON "iou_settlement"("from_user_id");

-- CreateIndex
CREATE INDEX "iou_settlement_to_user_id_idx" ON "iou_settlement"("to_user_id");

-- AddForeignKey
ALTER TABLE "shared_expense" ADD CONSTRAINT "shared_expense_paid_by_id_fkey" FOREIGN KEY ("paid_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_entry" ADD CONSTRAINT "iou_entry_creditor_id_fkey" FOREIGN KEY ("creditor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_entry" ADD CONSTRAINT "iou_entry_debtor_id_fkey" FOREIGN KEY ("debtor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_entry" ADD CONSTRAINT "iou_entry_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_entry" ADD CONSTRAINT "iou_entry_shared_expense_id_fkey" FOREIGN KEY ("shared_expense_id") REFERENCES "shared_expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_settlement" ADD CONSTRAINT "iou_settlement_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_settlement" ADD CONSTRAINT "iou_settlement_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "iou_settlement" ADD CONSTRAINT "iou_settlement_txn_id_fkey" FOREIGN KEY ("txn_id") REFERENCES "txn"("id") ON DELETE SET NULL ON UPDATE CASCADE;
