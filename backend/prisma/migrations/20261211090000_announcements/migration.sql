-- Site-wide announcement banner, managed in the admin workspace.
CREATE TYPE "AnnouncementType" AS ENUM ('EMERGENCY', 'WARNING', 'INFO', 'SUCCESS');

CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "type" "AnnouncementType" NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "messageAm" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Announcement_isPublished_expiresAt_idx" ON "Announcement"("isPublished", "expiresAt");

ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
