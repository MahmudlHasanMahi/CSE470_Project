/*
  Warnings:

  - You are about to drop the column `rules` on the `wallet_member` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "wallet" ADD COLUMN     "daily_limit" DECIMAL(14,2),
ADD COLUMN     "monthly_limit" DECIMAL(14,2),
ADD COLUMN     "per_transaction_limit" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "wallet_member" DROP COLUMN "rules";
