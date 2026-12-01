-- CreateEnum
CREATE TYPE "StatisticsStatus" AS ENUM ('draft', 'published');

-- CreateTable
CREATE TABLE "statistics_publications" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "year" INTEGER,
    "status" "StatisticsStatus" NOT NULL DEFAULT 'draft',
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

    CONSTRAINT "statistics_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statistics_managers" (
    "user_id" UUID NOT NULL,
    "added_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "statistics_managers_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "statistics_publications_stored_file_id_key" ON "statistics_publications"("stored_file_id");

-- CreateIndex
CREATE INDEX "statistics_publications_status_year_idx" ON "statistics_publications"("status", "year" DESC);

-- CreateIndex
CREATE INDEX "statistics_publications_kind_idx" ON "statistics_publications"("kind");
