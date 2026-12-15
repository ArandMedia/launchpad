CREATE TABLE "OmnisLibrary" (
  "ownerId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "version" TEXT NOT NULL DEFAULT '',
  "adoptedOn" TEXT NOT NULL DEFAULT '',
  "sourceName" TEXT NOT NULL DEFAULT '',
  "sections" JSONB NOT NULL DEFAULT '[]',
  "entryCount" INTEGER NOT NULL DEFAULT 0,
  "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OmnisLibrary_pkey" PRIMARY KEY ("ownerId")
);

CREATE TABLE "OmnisLibraryEntry" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "sectionCode" TEXT NOT NULL,
  "sectionTitle" TEXT NOT NULL,
  "sectionOrder" INTEGER NOT NULL,
  "order" INTEGER NOT NULL,
  "level" INTEGER NOT NULL DEFAULT 1,
  "heading" TEXT NOT NULL,
  "anchor" TEXT NOT NULL,
  "page" INTEGER,
  "text" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "OmnisLibraryEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OmnisLibraryEntry_ownerId_sectionOrder_order_idx"
ON "OmnisLibraryEntry"("ownerId", "sectionOrder", "order");

CREATE INDEX "OmnisLibraryEntry_ownerId_sectionCode_order_idx"
ON "OmnisLibraryEntry"("ownerId", "sectionCode", "order");
