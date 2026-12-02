-- Un nom par dossier (sans tenir compte de la casse), hors corbeille : un nouveau dépôt du même nom devient une
-- nouvelle version (EF-36). Index partiels : Prisma ne sait pas les déclarer.
CREATE UNIQUE INDEX "documents_files_unique_name" ON "documents_files"
  ("space_id", COALESCE("folder_id", '00000000-0000-0000-0000-000000000000'::uuid), lower("name"))
  WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "documents_folders_unique_name" ON "documents_folders"
  ("space_id", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), lower("name"))
  WHERE "deleted_at" IS NULL;

-- Une ligne de la liste nommée vise un agent ou une direction, jamais les deux ni aucun.
ALTER TABLE "documents_file_access" ADD CONSTRAINT "documents_file_access_target"
  CHECK (("user_id" IS NULL) <> ("department_id" IS NULL));
