-- CreateTable
CREATE TABLE "tools_tools" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "abbreviation" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "platforms" TEXT[],
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tools_tools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tools_versions" (
    "id" UUID NOT NULL,
    "tool_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "stored_file_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "scan_status" TEXT NOT NULL DEFAULT 'pending',
    "uploaded_by_id" UUID NOT NULL,
    "published_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tools_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tools_usage" (
    "tool_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "tools_usage_pkey" PRIMARY KEY ("tool_id","day")
);

-- CreateTable
CREATE TABLE "tools_requests" (
    "id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "justification" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'received',
    "response" TEXT,
    "responded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tools_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tools_tools_name_key" ON "tools_tools"("name");
CREATE INDEX "tools_tools_category_id_idx" ON "tools_tools"("category_id");
CREATE UNIQUE INDEX "tools_versions_stored_file_id_key" ON "tools_versions"("stored_file_id");
CREATE UNIQUE INDEX "tools_versions_tool_id_version_key" ON "tools_versions"("tool_id", "version");
CREATE INDEX "tools_versions_tool_id_published_at_idx" ON "tools_versions"("tool_id", "published_at");
CREATE INDEX "tools_requests_requester_id_created_at_idx" ON "tools_requests"("requester_id", "created_at");
CREATE INDEX "tools_requests_status_created_at_idx" ON "tools_requests"("status", "created_at");

-- Un seul pack recommandé à la fois (EF-43).
CREATE UNIQUE INDEX "tools_tools_one_featured" ON "tools_tools"("featured") WHERE "featured" = true;

-- AddForeignKey
ALTER TABLE "tools_versions" ADD CONSTRAINT "tools_versions_tool_id_fkey" FOREIGN KEY ("tool_id") REFERENCES "tools_tools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tools_usage" ADD CONSTRAINT "tools_usage_tool_id_fkey" FOREIGN KEY ("tool_id") REFERENCES "tools_tools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
