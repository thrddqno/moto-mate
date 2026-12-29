-- V9: Remember which phone changes were applied, so resending them is harmless.
CREATE TABLE moto_mate.applied_sync_ops (
    id UUID PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
