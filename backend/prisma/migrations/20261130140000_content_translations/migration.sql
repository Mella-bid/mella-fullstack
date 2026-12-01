-- AlterTable
ALTER TABLE "Auction" ADD COLUMN     "translations" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "AuctionCategory" ADD COLUMN     "translations" JSONB NOT NULL DEFAULT '{}';
