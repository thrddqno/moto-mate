-- Lets a phone tell this database from another one, or from an older copy of itself.
CREATE TABLE moto_mate.server_identity (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    id UUID NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO moto_mate.server_identity DEFAULT VALUES;

-- One per sync. A database restored from a backup lacks the ones issued after it.
CREATE TABLE moto_mate.sync_checkpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Written by the backup container after each verified backup.
CREATE TABLE moto_mate.backup_runs (
    finished_at TIMESTAMP WITH TIME ZONE PRIMARY KEY DEFAULT NOW(),
    size_bytes BIGINT NOT NULL
);
