-- CreateTable
CREATE TABLE "news_attachments" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "stored_file_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "scan_status" TEXT NOT NULL DEFAULT 'pending',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "news_attachments_stored_file_id_key" ON "news_attachments"("stored_file_id");

-- CreateIndex
CREATE INDEX "news_attachments_post_id_role_sort_order_idx" ON "news_attachments"("post_id", "role", "sort_order");

-- Une seule image par publication.
CREATE UNIQUE INDEX "news_attachments_one_image" ON "news_attachments"("post_id") WHERE "role" = 'image';

-- AddForeignKey
ALTER TABLE "news_attachments" ADD CONSTRAINT "news_attachments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "news_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
