-- Journal d'audit en écriture seule (EF-06, ES-09).
-- Un déclencheur refuse toute modification, suppression ou vidage, quel que soit le compte
-- qui se connecte. En phase 6, le compte applicatif perdra en plus les droits UPDATE/DELETE/TRUNCATE
-- (le déclencheur reste en seconde barrière).

CREATE OR REPLACE FUNCTION audit_log_forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log est en écriture seule (% interdit)', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION audit_log_forbid_change();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_forbid_change();
