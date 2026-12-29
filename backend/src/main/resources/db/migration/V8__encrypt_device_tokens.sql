-- V8: Replace plaintext device tokens with encrypted storage.
-- Existing tokens are intentionally invalidated so plaintext is not transformed in SQL.
DELETE FROM moto_mate.device_tokens;

DROP INDEX IF EXISTS moto_mate.idx_dedvice_tokens_token;
DROP INDEX IF EXISTS moto_mate.idx_device_tokens_token;

ALTER TABLE moto_mate.device_tokens
    DROP COLUMN token,
    ADD COLUMN token_ciphertext TEXT NOT NULL,
    ADD COLUMN token_iv VARCHAR(32) NOT NULL,
    ADD COLUMN token_hash VARCHAR(128) NOT NULL,
    ADD COLUMN key_version VARCHAR(64) NOT NULL,
    ADD COLUMN last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL;

CREATE UNIQUE INDEX idx_device_tokens_token_hash ON moto_mate.device_tokens(token_hash);
