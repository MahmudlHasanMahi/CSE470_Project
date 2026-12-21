-- Allow a user to own more than one wallet (e.g. manager-created wallets).
DROP INDEX "wallet_user_id_key";
CREATE INDEX "wallet_user_id_idx" ON "wallet"("user_id");
