-- txn.payment_method and the category/budget/budget_item tables already exist
-- from earlier migrations, so this migration only adds the health snapshot.

CREATE TABLE "financial_health_snapshot" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "components" JSONB NOT NULL,
    "income" DECIMAL(14,2) NOT NULL,
    "expenses" DECIMAL(14,2) NOT NULL,
    "debt_payments" DECIMAL(14,2) NOT NULL,
    "savings_rate" DECIMAL(6,1),
    "total_debt_remaining" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_health_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "financial_health_snapshot_user_id_month_key" ON "financial_health_snapshot"("user_id", "month");

ALTER TABLE "financial_health_snapshot" ADD CONSTRAINT "financial_health_snapshot_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
