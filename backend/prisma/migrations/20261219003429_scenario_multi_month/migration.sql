ALTER TABLE "financial_scenario"
ADD COLUMN "horizon_months" INTEGER NOT NULL DEFAULT 12;

ALTER TABLE "financial_scenario_item"
ALTER COLUMN "amount" DROP NOT NULL,
ADD COLUMN "start_month" INTEGER,
ADD COLUMN "percent" DECIMAL(6,2),
ADD COLUMN "category_id" TEXT;

ALTER TABLE "financial_scenario_item"
ADD CONSTRAINT "financial_scenario_item_category_id_fkey"
FOREIGN KEY ("category_id") REFERENCES "category"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
