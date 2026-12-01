-- AlterTable
ALTER TABLE "ai_recommendations" ADD COLUMN     "accepted_at" TIMESTAMPTZ;

-- CreateIndex
CREATE INDEX "coin_transactions_habit_id_idx" ON "coin_transactions"("habit_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");
