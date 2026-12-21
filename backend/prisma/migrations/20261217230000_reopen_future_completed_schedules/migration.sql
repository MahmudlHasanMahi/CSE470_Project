UPDATE "recurring_payments"
SET "status" = 'ACTIVE'
WHERE "status" = 'COMPLETED'
  AND "end_date"::date >= CURRENT_DATE;
