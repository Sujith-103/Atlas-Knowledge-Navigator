-- ATLAS v2.0 Security Hardening: per-workspace entity uniqueness (preserves all existing rows)

DO $$
DECLARE
    cname TEXT;
BEGIN
    SELECT con.conname INTO cname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'entities'
      AND con.contype = 'u'
      AND array_length(con.conkey, 1) = 1
      AND att.attname = 'normalized_name'
    LIMIT 1;

    IF cname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE entities DROP CONSTRAINT %I', cname);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_entities_workspace_normalized
    ON entities (workspace_id, normalized_name);

-- Speed up pgvector workspace filtering and relationship lookup checks
CREATE INDEX IF NOT EXISTS idx_rel_ws_pair
    ON relationships (workspace_id, source_id, target_id);
CREATE INDEX IF NOT EXISTS idx_documents_ws_created
    ON documents (workspace_id, created_at DESC);
