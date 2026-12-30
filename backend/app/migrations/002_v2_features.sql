-- ATLAS v2.0 idempotent schema upgrade (preserves all existing v1 data & vector(768) columns)

ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS collection TEXT NOT NULL DEFAULT 'General',
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS content_hash TEXT,
    ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'default',
    ADD COLUMN IF NOT EXISTS previous_version_id UUID REFERENCES documents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id);
CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents(collection);

ALTER TABLE entities
    ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS original_labels TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_entities_workspace ON entities(workspace_id);
CREATE INDEX IF NOT EXISTS idx_entities_cluster ON entities(cluster);

ALTER TABLE relationships
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS confidence REAL NOT NULL DEFAULT 0.85,
    ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_rel_workspace ON relationships(workspace_id);
CREATE INDEX IF NOT EXISTS idx_rel_relation ON relationships(relation);

CREATE TABLE IF NOT EXISTS collections (
    id UUID PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#8B5CF6',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS entity_merges (
    id UUID PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    canonical_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
    merged_entity_id TEXT NOT NULL,
    merged_label TEXT NOT NULL,
    original_snapshot JSONB NOT NULL,
    reason TEXT NOT NULL DEFAULT 'manual',
    similarity REAL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entity_merges_canonical ON entity_merges(canonical_entity_id);
CREATE INDEX IF NOT EXISTS idx_entity_merges_workspace ON entity_merges(workspace_id);

-- Backfill original_labels so provenance is always preserved before any manual merge
UPDATE entities
SET original_labels = ARRAY[label]
WHERE array_length(original_labels, 1) IS NULL;
