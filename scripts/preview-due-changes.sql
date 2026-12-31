-- Read-only. Lists every task whose due point V11 will change. Run it before deploying Phase 1b:
--   docker exec -i motomate_postgres psql -U motomate_admin -d motomate_dev < scripts/preview-due-changes.sql
BEGIN READ ONLY;
SELECT m.name AS bike, t.name AS task,
       s.last_service_mileage AS last_km_now, l.mileage_at_service AS last_km_after,
       s.last_service_date AS last_date_now, l.date_of_service AS last_date_after,
       s.next_due_mileage AS due_km_now,
       CASE WHEN s.interval_type <> 'DATE' THEN l.mileage_at_service + s.interval_mileage END AS due_km_after,
       s.next_due_date AS due_date_now,
       CASE WHEN s.interval_type <> 'MILEAGE' THEN l.date_of_service + s.interval_days END AS due_date_after
FROM moto_mate.maintenance_schedules s
JOIN moto_mate.motorcycles m ON m.id = s.motorcycle_id AND m.deleted_at IS NULL
JOIN moto_mate.maintenance_templates t ON t.id = s.template_id
JOIN (SELECT DISTINCT ON (schedule_id) schedule_id, mileage_at_service, date_of_service
      FROM moto_mate.service_logs WHERE deleted_at IS NULL
      ORDER BY schedule_id, date_of_service DESC, created_at DESC) l ON l.schedule_id = s.id
WHERE s.deleted_at IS NULL
  AND (s.last_service_mileage, s.last_service_date) IS DISTINCT FROM (l.mileage_at_service, l.date_of_service);
SELECT m.name AS bike, l.date_of_service AS future_date_that_stops_the_upgrade, l.id
FROM moto_mate.service_logs l JOIN moto_mate.motorcycles m ON m.id = l.motorcycle_id
WHERE l.deleted_at IS NULL AND l.date_of_service > (NOW() AT TIME ZONE 'Asia/Manila')::date;
ROLLBACK;
