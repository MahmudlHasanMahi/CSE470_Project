DROP INDEX "payment_notifications_recurring_payment_id_type_due_date_key";

CREATE UNIQUE INDEX "payment_notifications_user_recurring_type_date_key"
ON "payment_notifications"("user_id", "recurring_payment_id", "type", "due_date");
