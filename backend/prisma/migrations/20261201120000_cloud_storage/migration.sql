-- Photos and profile pictures leave the local disk (free hosts such as Render have no persistent disk).

-- Auction photos: record which store holds each one. Existing photos stay on the local disk; their key
-- now includes the folder ("auctions/<auctionId>/<file>") so the storage layer can find them.
ALTER TABLE "AuctionImage" ADD COLUMN "storage" TEXT NOT NULL DEFAULT 'local';
UPDATE "AuctionImage" SET "file" = 'auctions/' || "auctionId" || '/' || "file" WHERE position('/' in "file") = 0;

-- Profile pictures move into the database. Existing files on disk are not copied, so those people
-- simply have no picture until they upload one again.
UPDATE "UserProfile" SET "avatarMime" = NULL WHERE "avatarFile" IS NOT NULL;
ALTER TABLE "UserProfile" DROP COLUMN "avatarFile";

CREATE TABLE "UserAvatar" (
    "userId" UUID NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
