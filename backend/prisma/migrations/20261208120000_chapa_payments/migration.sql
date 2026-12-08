-- Chapa online payments
ALTER TYPE "PaymentProvider" ADD VALUE 'CHAPA';
ALTER TYPE "PaymentStatus" ADD VALUE 'AWAITING_PAYMENT';
ALTER TYPE "PaymentStatus" ADD VALUE 'EXPIRED';

ALTER TABLE "Payment" ADD COLUMN "providerRef" TEXT,
ADD COLUMN "paymentMethod" TEXT,
ADD COLUMN "checkoutUrl" TEXT;
