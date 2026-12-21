CREATE TABLE "iou_settlement_notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "settlement_id" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "iou_settlement_notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "iou_settlement_notifications_user_id_settlement_id_key"
ON "iou_settlement_notifications"("user_id", "settlement_id");

CREATE INDEX "iou_settlement_notifications_user_id_is_read_created_at_idx"
ON "iou_settlement_notifications"("user_id", "is_read", "created_at");

ALTER TABLE "iou_settlement_notifications"
ADD CONSTRAINT "iou_settlement_notifications_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "iou_settlement_notifications"
ADD CONSTRAINT "iou_settlement_notifications_settlement_id_fkey"
FOREIGN KEY ("settlement_id") REFERENCES "iou_settlement"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
