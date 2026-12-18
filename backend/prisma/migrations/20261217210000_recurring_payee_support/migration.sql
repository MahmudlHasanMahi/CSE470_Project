CREATE TYPE "RecurringPaymentKind" AS ENUM ('PERSONAL', 'SALARY', 'DEPARTMENTAL');

ALTER TABLE "recurring_payments"
ADD COLUMN "recipient_user_id" TEXT,
ADD COLUMN "department_id" TEXT,
ADD COLUMN "category_id" TEXT,
ADD COLUMN "kind" "RecurringPaymentKind" NOT NULL DEFAULT 'PERSONAL';

CREATE INDEX "recurring_payments_department_id_status_idx"
ON "recurring_payments"("department_id", "status");

CREATE INDEX "recurring_payments_recipient_user_id_idx"
ON "recurring_payments"("recipient_user_id");

ALTER TABLE "recurring_payments"
ADD CONSTRAINT "recurring_payments_recipient_user_id_fkey"
FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "recurring_payments"
ADD CONSTRAINT "recurring_payments_department_id_fkey"
FOREIGN KEY ("department_id") REFERENCES "department"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "recurring_payments"
ADD CONSTRAINT "recurring_payments_category_id_fkey"
FOREIGN KEY ("category_id") REFERENCES "category"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
