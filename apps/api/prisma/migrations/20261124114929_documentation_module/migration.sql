-- CreateEnum
CREATE TYPE "DocumentationStatus" AS ENUM ('draft', 'in_force', 'repealed');

-- CreateTable
CREATE TABLE "documentation_texts" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT,
    "summary" TEXT NOT NULL,
    "signed_on" DATE,
    "effective_on" DATE,
    "status" "DocumentationStatus" NOT NULL DEFAULT 'draft',
    "replaces_id" UUID,
    "stored_file_id" UUID,
    "file_name" TEXT,
    "file_extension" TEXT,
    "file_size" BIGINT,
    "scan_status" TEXT,
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID NOT NULL,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documentation_texts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documentation_texts_stored_file_id_key" ON "documentation_texts"("stored_file_id");

-- CreateIndex
CREATE INDEX "documentation_texts_status_effective_on_idx" ON "documentation_texts"("status", "effective_on" DESC);

-- CreateIndex
CREATE INDEX "documentation_texts_kind_idx" ON "documentation_texts"("kind");

-- CreateIndex
CREATE INDEX "documentation_texts_replaces_id_idx" ON "documentation_texts"("replaces_id");
