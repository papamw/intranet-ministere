-- Le ministère s'appelle « Ministère des Infrastructures » (l'ancienne valeur par défaut était plus longue).
-- Seule la valeur par défaut restée inchangée est remplacée : un nom saisi par l'administrateur est conservé.
UPDATE "settings"
SET "value" = '"Ministère des Infrastructures"'::jsonb, "updated_at" = CURRENT_TIMESTAMP
WHERE "key" = 'ministry.name'
  AND "value" = '"Ministère des Infrastructures, des Transports Terrestres et Aériens"'::jsonb;
