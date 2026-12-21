-- CreateEnum
CREATE TYPE "PaymentNotificationType" AS ENUM ('UPCOMING', 'OVERDUE', 'ENDING');

-- AlterTable
ALTER TABLE "recurring_payments" ADD COLUMN     "reminder_days_before" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "payment_notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "recurring_payment_id" TEXT NOT NULL,
    "type" "PaymentNotificationType" NOT NULL,
    "message" TEXT NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_notifications_user_id_is_read_created_at_idx" ON "payment_notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_notifications_recurring_payment_id_type_due_date_key" ON "payment_notifications"("recurring_payment_id", "type", "due_date");

-- AddForeignKey
ALTER TABLE "payment_notifications" ADD CONSTRAINT "payment_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_notifications" ADD CONSTRAINT "payment_notifications_recurring_payment_id_fkey" FOREIGN KEY ("recurring_payment_id") REFERENCES "recurring_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
