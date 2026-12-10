-- AlterEnum
ALTER TYPE "CoinTransactionType" ADD VALUE 'perfect_day_bonus';

-- AlterTable
ALTER TABLE "coin_transactions" ADD COLUMN     "idempotency_key" VARCHAR(100);

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "gamification_backfilled_at" TIMESTAMPTZ,
ADD COLUMN     "longest_streak" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "streak_freezes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "user_badges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "badge_id" VARCHAR(50) NOT NULL,
    "earned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seen_at" TIMESTAMPTZ,

    CONSTRAINT "user_badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "streak_freeze_uses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "streak_freeze_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_badges_user_id_seen_at_idx" ON "user_badges"("user_id", "seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_badges_user_id_badge_id_key" ON "user_badges"("user_id", "badge_id");

-- CreateIndex
CREATE UNIQUE INDEX "streak_freeze_uses_user_id_date_key" ON "streak_freeze_uses"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "coin_transactions_idempotency_key_key" ON "coin_transactions"("idempotency_key");

-- AddForeignKey
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streak_freeze_uses" ADD CONSTRAINT "streak_freeze_uses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written (Prisma does not diff CHECK constraints): at most 2 streak freezes in hand.
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_streak_freezes_range" CHECK ("streak_freezes" BETWEEN 0 AND 2);
