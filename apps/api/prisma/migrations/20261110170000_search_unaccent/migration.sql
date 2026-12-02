-- Recherche globale (EF-04) : comparaison sans accents (« reunion » trouve « réunion »).
-- `unaccent` est une extension de confiance de PostgreSQL : le propriétaire de la base peut la créer.
CREATE EXTENSION IF NOT EXISTS unaccent;
