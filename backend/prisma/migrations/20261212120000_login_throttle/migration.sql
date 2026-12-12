-- Failed sign-ins counted per account and IP address, so a stranger cannot lock the owner out.
CREATE TABLE "LoginThrottle" (
    "subject" TEXT NOT NULL,
    "ipAddress" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("subject","ipAddress")
);

CREATE INDEX "LoginThrottle_updatedAt_idx" ON "LoginThrottle"("updatedAt");
