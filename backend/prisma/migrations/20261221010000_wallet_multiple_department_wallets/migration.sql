-- Allow more than one wallet per department (e.g. manager-created departmental wallets).
DROP INDEX "wallet_department_id_key";
CREATE INDEX "wallet_department_id_idx" ON "wallet"("department_id");
