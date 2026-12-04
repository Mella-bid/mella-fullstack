-- AlterTable
ALTER TABLE "User" ADD COLUMN     "preferredLanguage" VARCHAR(5);
-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "messageKey" TEXT,
ADD COLUMN     "messageParams" JSONB;
