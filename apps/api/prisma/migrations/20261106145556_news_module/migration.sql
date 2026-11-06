-- CreateEnum
CREATE TYPE "NewsStatus" AS ENUM ('draft', 'submitted', 'published', 'rejected', 'archived');

-- CreateTable
CREATE TABLE "news_posts" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "body_text" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "status" "NewsStatus" NOT NULL DEFAULT 'draft',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "rejection_reason" TEXT,
    "publish_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "notified_at" TIMESTAMPTZ(6),
    "number" INTEGER,
    "number_year" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedes_id" UUID,
    "superseded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "news_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "news_counters" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "news_counters_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "news_events" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "event_date" DATE NOT NULL,
    "event_time" TEXT,
    "location" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "news_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "news_posts_status_publish_at_idx" ON "news_posts"("status", "publish_at" DESC);

-- CreateIndex
CREATE INDEX "news_posts_author_id_status_idx" ON "news_posts"("author_id", "status");

-- CreateIndex
CREATE INDEX "news_posts_category_id_idx" ON "news_posts"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "news_posts_number_year_number_version_key" ON "news_posts"("number_year", "number", "version");

-- CreateIndex
CREATE INDEX "news_events_event_date_idx" ON "news_events"("event_date");
