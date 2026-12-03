-- Marks a notification that Telegram shows as a photo card of its auction.
ALTER TABLE "Notification" ADD COLUMN "auctionCard" BOOLEAN NOT NULL DEFAULT false;
