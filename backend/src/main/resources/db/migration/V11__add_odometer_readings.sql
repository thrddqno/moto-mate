DO $$
DECLARE found TEXT;
BEGIN
    SELECT string_agg(l.id || ' (' || l.date_of_service || ')', ', ') INTO found
    FROM moto_mate.service_logs l
    WHERE l.deleted_at IS NULL AND l.date_of_service > (NOW() AT TIME ZONE 'Asia/Manila')::date;
    IF found IS NOT NULL THEN
        RAISE EXCEPTION 'Nothing was changed. These services are dated in the future; correct them first: %', found;
    END IF;
END $$;

CREATE TABLE moto_mate.odometer_readings (
    id UUID PRIMARY KEY,
    motorcycle_id UUID NOT NULL REFERENCES moto_mate.motorcycles(id),
    mileage INTEGER NOT NULL CHECK (mileage >= 0),
    date_read DATE NOT NULL,
    source VARCHAR(20) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_odometer_readings_motorcycle_id ON moto_mate.odometer_readings(motorcycle_id);

-- Each bike's first reading shares its ID, so the phone and server create the same one.
-- Placed after every existing service, so no odometer changes here.
INSERT INTO moto_mate.odometer_readings (id, motorcycle_id, mileage, date_read, source, created_at, updated_at)
SELECT m.id, m.id, GREATEST(m.current_mileage, 0),
       GREATEST((m.updated_at AT TIME ZONE 'Asia/Manila')::date, MAX(l.date_of_service)),
       'IMPORTED',
       GREATEST(m.updated_at, MAX(l.created_at)), GREATEST(m.updated_at, MAX(l.created_at))
FROM moto_mate.motorcycles m
LEFT JOIN moto_mate.service_logs l ON l.motorcycle_id = m.id AND l.deleted_at IS NULL
GROUP BY m.id;

-- Where a task counts from when it has no services. Unknown for tasks that were already logged.
ALTER TABLE moto_mate.maintenance_schedules ADD COLUMN start_mileage INTEGER, ADD COLUMN start_date DATE;
UPDATE moto_mate.maintenance_schedules s
SET start_mileage = s.last_service_mileage, start_date = s.last_service_date
WHERE NOT EXISTS (SELECT 1 FROM moto_mate.service_logs l WHERE l.schedule_id = s.id AND l.deleted_at IS NULL);

-- Last done becomes the latest service by date, not the one entered last.
UPDATE moto_mate.maintenance_schedules s
SET last_service_mileage = l.mileage_at_service,
    last_service_date = l.date_of_service,
    next_due_mileage = CASE WHEN s.interval_type <> 'DATE' AND s.interval_mileage IS NOT NULL
        THEN l.mileage_at_service + s.interval_mileage ELSE s.next_due_mileage END,
    next_due_date = CASE WHEN s.interval_type <> 'MILEAGE' AND s.interval_days IS NOT NULL
        THEN l.date_of_service + s.interval_days ELSE s.next_due_date END,
    updated_at = NOW()
FROM (SELECT DISTINCT ON (schedule_id) schedule_id, mileage_at_service, date_of_service
      FROM moto_mate.service_logs WHERE deleted_at IS NULL
      ORDER BY schedule_id, date_of_service DESC, created_at DESC) l
WHERE l.schedule_id = s.id
  AND (s.last_service_mileage, s.last_service_date) IS DISTINCT FROM (l.mileage_at_service, l.date_of_service);
