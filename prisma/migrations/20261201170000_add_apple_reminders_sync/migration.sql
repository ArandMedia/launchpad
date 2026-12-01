CREATE TABLE "LifeOSAppleReminders" (
  "ownerId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "snapshotAt" TIMESTAMP(3),
  "lastSyncedAt" TIMESTAMP(3),
  "ciphertext" TEXT,
  "iv" TEXT,
  "authTag" TEXT,

  CONSTRAINT "LifeOSAppleReminders_pkey" PRIMARY KEY ("ownerId")
);

CREATE UNIQUE INDEX "LifeOSAppleReminders_tokenHash_key" ON "LifeOSAppleReminders"("tokenHash");
