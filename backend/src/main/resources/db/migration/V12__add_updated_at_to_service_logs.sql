-- Services can now be edited. Each edit and delete is checked against the version it was made from.
ALTER TABLE moto_mate.service_logs ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE;
UPDATE moto_mate.service_logs SET updated_at = COALESCE(created_at, NOW());
ALTER TABLE moto_mate.service_logs ALTER COLUMN updated_at SET DEFAULT NOW(), ALTER COLUMN updated_at SET NOT NULL;
