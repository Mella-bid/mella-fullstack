-- "Connect Telegram" from the website: one-time bot links, approved by the signed-in owner.
CREATE TABLE "TelegramLinkRequest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "telegramId" TEXT,
    "telegramUsername" TEXT,
    "telegramName" TEXT,
    "startedAt" TIMESTAMP(3),
    "linkedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramLinkRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TelegramLinkRequest_tokenHash_key" ON "TelegramLinkRequest"("tokenHash");
CREATE INDEX "TelegramLinkRequest_userId_createdAt_idx" ON "TelegramLinkRequest"("userId", "createdAt");

ALTER TABLE "TelegramLinkRequest" ADD CONSTRAINT "TelegramLinkRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
