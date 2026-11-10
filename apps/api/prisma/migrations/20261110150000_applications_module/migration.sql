-- CreateTable
CREATE TABLE "applications_apps" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "abbreviation" TEXT NOT NULL,
    "domain_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "guide_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'production',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "applications_apps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications_usage" (
    "app_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "applications_usage_pkey" PRIMARY KEY ("app_id","day")
);

-- CreateTable
CREATE TABLE "applications_ideas" (
    "id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'received',
    "response" TEXT,
    "responded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "applications_ideas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "applications_apps_name_key" ON "applications_apps"("name");
CREATE INDEX "applications_apps_domain_id_sort_order_idx" ON "applications_apps"("domain_id", "sort_order");
CREATE INDEX "applications_ideas_author_id_created_at_idx" ON "applications_ideas"("author_id", "created_at");
CREATE INDEX "applications_ideas_status_created_at_idx" ON "applications_ideas"("status", "created_at");

-- AddForeignKey
ALTER TABLE "applications_usage" ADD CONSTRAINT "applications_usage_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "applications_apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
