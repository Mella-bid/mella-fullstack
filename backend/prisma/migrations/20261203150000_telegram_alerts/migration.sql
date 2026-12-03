-- Telegram alerts: which auction a notification is about, whether it was passed to the bot, the
-- customer's on/off choice, and whether the "closing soon" reminder went out.
ALTER TABLE "Notification" ADD COLUMN "auctionId" UUID, ADD COLUMN "pushedAt" TIMESTAMP(3);
CREATE INDEX "Notification_pushedAt_createdAt_idx" ON "Notification"("pushedAt", "createdAt");
ALTER TABLE "User" ADD COLUMN "telegramAlerts" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Auction" ADD COLUMN "closingSoonAt" TIMESTAMP(3);
