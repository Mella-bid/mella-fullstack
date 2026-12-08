-- Refunds can be sent back through Chapa's refund API.
CREATE TYPE "RefundMethod" AS ENUM ('MANUAL', 'CHAPA');

ALTER TABLE "Refund"
  ADD COLUMN "method" "RefundMethod" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "providerKey" TEXT,
  ADD COLUMN "providerRef" TEXT,
  ADD COLUMN "providerStatus" TEXT,
  ADD COLUMN "providerCheckedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Refund_providerKey_key" ON "Refund"("providerKey");
CREATE UNIQUE INDEX "Refund_providerRef_key" ON "Refund"("providerRef");
CREATE INDEX "Refund_method_status_idx" ON "Refund"("method", "status");
