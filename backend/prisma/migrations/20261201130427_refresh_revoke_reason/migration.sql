-- CreateEnum
CREATE TYPE "RefreshTokenRevokeReason" AS ENUM ('rotated', 'logout', 'password_change', 'reset', 'reuse_detected');

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "revoke_reason" "RefreshTokenRevokeReason";
