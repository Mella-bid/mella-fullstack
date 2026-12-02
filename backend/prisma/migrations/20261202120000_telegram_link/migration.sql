-- Telegram accounts are linked only through data Telegram signs (the Mini App), keyed by the permanent
-- Telegram user id. Usernames people typed themselves were never verified (anyone could enter anyone's),
-- so they are cleared; the username is now only a display copy of what Telegram reports.
ALTER TABLE "User" ADD COLUMN "telegramId" TEXT,
ADD COLUMN "telegramLinkedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");

UPDATE "User" SET "telegramUsername" = NULL WHERE "telegramId" IS NULL;
