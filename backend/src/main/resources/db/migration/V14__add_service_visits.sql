CREATE TABLE moto_mate.service_visits (
    id UUID PRIMARY KEY,
    motorcycle_id UUID NOT NULL REFERENCES moto_mate.motorcycles(id),
    date_of_service DATE NOT NULL,
    mileage INTEGER NOT NULL CHECK (mileage >= 0),
    -- Only when it differs from the sum of the costs below it.
    total NUMERIC(10, 2) CHECK (total >= 0),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_service_visits_motorcycle_id ON moto_mate.service_visits(motorcycle_id);

-- Work that is not on the schedule. Apart from service_logs, whose readers all expect a task.
CREATE TABLE moto_mate.visit_other_items (
    visit_id UUID NOT NULL REFERENCES moto_mate.service_visits(id),
    position INTEGER NOT NULL,
    name VARCHAR(255) NOT NULL,
    cost NUMERIC(10, 2) CHECK (cost >= 0),
    notes TEXT,
    PRIMARY KEY (visit_id, position)
);

-- Nullable, so an older version of the server can still add services.
ALTER TABLE moto_mate.service_logs ADD COLUMN visit_id UUID REFERENCES moto_mate.service_visits(id);
CREATE INDEX idx_service_logs_visit_id ON moto_mate.service_logs(visit_id);

-- Services of one bike, date and odometer become one visit, as History already shows them. The phone picks the same ID.
CREATE TEMPORARY TABLE visit_groups AS
SELECT MIN(id::text COLLATE "C")::uuid AS visit_id, motorcycle_id, date_of_service, mileage_at_service,
       MIN(COALESCE(created_at, updated_at)) AS created_at, MAX(updated_at) AS updated_at
FROM moto_mate.service_logs WHERE deleted_at IS NULL
GROUP BY motorcycle_id, date_of_service, mileage_at_service;

INSERT INTO moto_mate.service_visits (id, motorcycle_id, date_of_service, mileage, created_at, updated_at)
SELECT visit_id, motorcycle_id, date_of_service, GREATEST(mileage_at_service, 0), created_at, updated_at FROM visit_groups;

UPDATE moto_mate.service_logs l SET visit_id = g.visit_id FROM visit_groups g
WHERE l.deleted_at IS NULL AND (l.motorcycle_id, l.date_of_service, l.mileage_at_service)
    = (g.motorcycle_id, g.date_of_service, g.mileage_at_service);
DROP TABLE visit_groups;
