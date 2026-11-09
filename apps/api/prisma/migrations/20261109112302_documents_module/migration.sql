-- CreateEnum
CREATE TYPE "DocumentsAccessLevel" AS ENUM ('ministry', 'department', 'restricted');

-- CreateTable
CREATE TABLE "documents_spaces" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "department_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documents_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents_space_contributors" (
    "space_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "documents_space_contributors_pkey" PRIMARY KEY ("space_id","user_id")
);

-- CreateTable
CREATE TABLE "documents_folders" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by_id" UUID,
    "trashed_with_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documents_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents_files" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "folder_id" UUID,
    "name" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "access_level" "DocumentsAccessLevel" NOT NULL,
    "owner_id" UUID NOT NULL,
    "owner_name" TEXT NOT NULL,
    "current_version_id" UUID,
    "latest_status" TEXT NOT NULL DEFAULT 'pending',
    "size_bytes" BIGINT NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by_id" UUID,
    "trashed_with_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documents_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents_file_versions" (
    "id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "stored_file_id" UUID NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "scan_status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_file_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents_file_access" (
    "id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "user_id" UUID,
    "department_id" UUID,

    CONSTRAINT "documents_file_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "documents_spaces_active_sort_order_idx" ON "documents_spaces"("active", "sort_order");

-- CreateIndex
CREATE INDEX "documents_space_contributors_user_id_idx" ON "documents_space_contributors"("user_id");

-- CreateIndex
CREATE INDEX "documents_folders_space_id_parent_id_idx" ON "documents_folders"("space_id", "parent_id");

-- CreateIndex
CREATE INDEX "documents_folders_deleted_at_idx" ON "documents_folders"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "documents_files_current_version_id_key" ON "documents_files"("current_version_id");

-- CreateIndex
CREATE INDEX "documents_files_space_id_folder_id_deleted_at_idx" ON "documents_files"("space_id", "folder_id", "deleted_at");

-- CreateIndex
CREATE INDEX "documents_files_owner_id_idx" ON "documents_files"("owner_id");

-- CreateIndex
CREATE INDEX "documents_files_deleted_at_idx" ON "documents_files"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "documents_file_versions_stored_file_id_key" ON "documents_file_versions"("stored_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_file_versions_file_id_version_key" ON "documents_file_versions"("file_id", "version");

-- CreateIndex
CREATE INDEX "documents_file_access_file_id_idx" ON "documents_file_access"("file_id");

-- CreateIndex
CREATE INDEX "documents_file_access_user_id_idx" ON "documents_file_access"("user_id");

-- CreateIndex
CREATE INDEX "documents_file_access_department_id_idx" ON "documents_file_access"("department_id");

-- AddForeignKey
ALTER TABLE "documents_space_contributors" ADD CONSTRAINT "documents_space_contributors_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "documents_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_folders" ADD CONSTRAINT "documents_folders_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "documents_spaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_folders" ADD CONSTRAINT "documents_folders_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "documents_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_files" ADD CONSTRAINT "documents_files_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "documents_spaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_files" ADD CONSTRAINT "documents_files_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "documents_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_file_versions" ADD CONSTRAINT "documents_file_versions_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "documents_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents_file_access" ADD CONSTRAINT "documents_file_access_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "documents_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
