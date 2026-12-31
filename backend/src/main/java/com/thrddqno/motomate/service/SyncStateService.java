package com.thrddqno.motomate.service;

import com.thrddqno.motomate.dto.request.SyncRequest;
import com.thrddqno.motomate.exception.ServerMismatchException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Keeps a phone from losing records to an empty, restored or different database. */
@Service
@RequiredArgsConstructor
public class SyncStateService {

    private final JdbcTemplate jdbc;

    public UUID serverId() {
        return jdbc.queryForObject("SELECT id FROM moto_mate.server_identity", UUID.class);
    }

    /** Runs before anything is applied, so a mismatched server also stays unchanged. */
    public void requireMatch(SyncRequest request) {
        if (request.serverId() == null) {
            return;
        }
        boolean known = request.checkpoint() == null || Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM moto_mate.sync_checkpoints WHERE id = ?)", Boolean.class, request.checkpoint()));
        if (!known || !request.serverId().equals(serverId())) {
            throw new ServerMismatchException();
        }
    }

    public UUID newCheckpoint() {
        return jdbc.queryForObject("INSERT INTO moto_mate.sync_checkpoints DEFAULT VALUES RETURNING id", UUID.class);
    }

    /** Everything a snapshot leaves out because it, or its bike, was deleted. */
    public List<UUID> deletedIds(UUID userId) {
        return jdbc.queryForList("""
                SELECT id FROM moto_mate.motorcycles WHERE user_id = ? AND deleted_at IS NOT NULL
                UNION ALL SELECT x.id FROM moto_mate.maintenance_schedules x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id
                    WHERE m.user_id = ? AND (x.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL)
                UNION ALL SELECT x.id FROM moto_mate.service_logs x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id
                    WHERE m.user_id = ? AND (x.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL)
                UNION ALL SELECT x.id FROM moto_mate.odometer_readings x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id
                    WHERE m.user_id = ? AND (x.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL)
                UNION ALL SELECT x.id FROM moto_mate.fuel_fills x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id
                    WHERE m.user_id = ? AND (x.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL)
                UNION ALL SELECT x.id FROM moto_mate.service_visits x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id
                    WHERE m.user_id = ? AND (x.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL)
                """, UUID.class, userId, userId, userId, userId, userId, userId);
    }

    /** Adds records missing here and updates older ones. Never touches a newer or deleted record. */
    @Transactional
    public void restore(UUID userId, SyncRequest.Records r) {
        for (var m : each(r.motorcycles())) {
            jdbc.update("""
                    INSERT INTO moto_mate.motorcycles AS t (id, user_id, name, make, model, year, license_plate, vin, notes,
                        initial_mileage, current_mileage, is_active, image_url, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (id) DO UPDATE SET name = excluded.name, make = excluded.make, model = excluded.model,
                        year = excluded.year, license_plate = excluded.license_plate, vin = excluded.vin, notes = excluded.notes,
                        is_active = excluded.is_active, updated_at = excluded.updated_at
                    WHERE t.user_id = excluded.user_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, m.getId(), userId, m.getName(), m.getMake(), m.getModel(), m.getYear(), m.getLicensePlate(), m.getVin(),
                    m.getNotes(), m.getInitialMileage(), m.getCurrentMileage(), m.getIsActive(), m.getImageUrl(),
                    at(m.getCreatedAt()), at(m.getUpdatedAt()));
        }
        for (var s : each(r.schedules())) {
            jdbc.update("""
                    INSERT INTO moto_mate.maintenance_schedules AS t (id, motorcycle_id, template_id, interval_type, interval_mileage,
                        interval_days, last_service_mileage, last_service_date, start_mileage, start_date, next_due_mileage,
                        next_due_date, is_active, notifications_enabled, created_at, updated_at)
                    SELECT ?, m.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ? FROM moto_mate.motorcycles m WHERE m.id = ? AND m.user_id = ?
                    ON CONFLICT (id) DO UPDATE SET interval_type = excluded.interval_type, interval_mileage = excluded.interval_mileage,
                        interval_days = excluded.interval_days, is_active = excluded.is_active, updated_at = excluded.updated_at
                    WHERE t.motorcycle_id = excluded.motorcycle_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, s.getId(), s.getTemplateId(), s.getIntervalType().name(), s.getIntervalMileage(), s.getIntervalDays(),
                    s.getLastServiceMileage(), s.getLastServiceDate(), s.getStartMileage(), s.getStartDate(), s.getNextDueMileage(),
                    s.getNextDueDate(), s.getIsActive(), at(s.getCreatedAt()), at(s.getUpdatedAt()), s.getMotorcycleId(), userId);
        }
        for (var v : each(r.visits())) {
            int saved = jdbc.update("""
                    INSERT INTO moto_mate.service_visits AS t (id, motorcycle_id, date_of_service, mileage, total, notes,
                        created_at, updated_at)
                    SELECT ?, m.id, ?, ?, ?, ?, ?, ? FROM moto_mate.motorcycles m WHERE m.id = ? AND m.user_id = ?
                    ON CONFLICT (id) DO UPDATE SET date_of_service = excluded.date_of_service, mileage = excluded.mileage,
                        total = excluded.total, notes = excluded.notes, updated_at = excluded.updated_at
                    WHERE t.motorcycle_id = excluded.motorcycle_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, v.id(), v.dateOfService(), v.mileage(), v.total(), v.notes(), at(v.createdAt()), at(v.updatedAt()),
                    v.motorcycleId(), userId);
            if (saved == 1) {
                jdbc.update("DELETE FROM moto_mate.visit_other_items WHERE visit_id = ?", v.id());
                for (int i = 0; i < each(v.otherItems()).size(); i++) {
                    var o = v.otherItems().get(i);
                    jdbc.update("INSERT INTO moto_mate.visit_other_items (visit_id, position, name, cost, notes) VALUES (?, ?, ?, ?, ?)",
                            v.id(), i, o.getName(), o.getCost(), o.getNotes());
                }
            }
        }
        for (var l : each(r.serviceLogs())) {
            jdbc.update("""
                    INSERT INTO moto_mate.service_logs AS t (id, schedule_id, motorcycle_id, template_id, mileage_at_service,
                        date_of_service, cost, notes, created_at, updated_at, visit_id)
                    SELECT ?, s.id, s.motorcycle_id, s.template_id, ?, ?, ?, ?, ?, ?,
                        (SELECT v.id FROM moto_mate.service_visits v WHERE v.id = ? AND v.motorcycle_id = s.motorcycle_id) FROM moto_mate.maintenance_schedules s
                        JOIN moto_mate.motorcycles m ON m.id = s.motorcycle_id WHERE s.id = ? AND m.user_id = ?
                    ON CONFLICT (id) DO UPDATE SET schedule_id = excluded.schedule_id, template_id = excluded.template_id,
                        mileage_at_service = excluded.mileage_at_service, date_of_service = excluded.date_of_service,
                        cost = excluded.cost, notes = excluded.notes, updated_at = excluded.updated_at,
                        visit_id = COALESCE(excluded.visit_id, t.visit_id)
                    WHERE t.motorcycle_id = excluded.motorcycle_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, l.getId(), l.getMileageAtService(), l.getDateOfService(), l.getCost(), l.getNotes(), at(l.getCreatedAt()),
                    // Null from a copy saved before services could be edited.
                    at(l.getUpdatedAt() == null ? l.getCreatedAt() : l.getUpdatedAt()), l.getVisitId(), l.getScheduleId(), userId);
        }
        for (var o : each(r.readings())) {
            jdbc.update("""
                    INSERT INTO moto_mate.odometer_readings AS t (id, motorcycle_id, mileage, date_read, source, created_at, updated_at)
                    SELECT ?, m.id, ?, ?, ?, ?, ? FROM moto_mate.motorcycles m WHERE m.id = ? AND m.user_id = ?
                    ON CONFLICT (id) DO UPDATE SET mileage = excluded.mileage, date_read = excluded.date_read,
                        source = excluded.source, updated_at = excluded.updated_at
                    WHERE t.motorcycle_id = excluded.motorcycle_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, o.id(), o.mileage(), o.dateRead(), o.source().name(), at(o.createdAt()), at(o.updatedAt()),
                    o.motorcycleId(), userId);
        }
        for (var f : each(r.fuel())) {
            jdbc.update("""
                    INSERT INTO moto_mate.fuel_fills AS t (id, motorcycle_id, mileage, date_filled, litres, paid, full_tank,
                        missed_before, notes, created_at, updated_at)
                    SELECT ?, m.id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM moto_mate.motorcycles m WHERE m.id = ? AND m.user_id = ?
                    ON CONFLICT (id) DO UPDATE SET mileage = excluded.mileage, date_filled = excluded.date_filled,
                        litres = excluded.litres, paid = excluded.paid, full_tank = excluded.full_tank,
                        missed_before = excluded.missed_before, notes = excluded.notes, updated_at = excluded.updated_at
                    WHERE t.motorcycle_id = excluded.motorcycle_id AND t.deleted_at IS NULL AND t.updated_at < excluded.updated_at
                    """, f.id(), f.mileage(), f.dateFilled(), f.litres(), f.paid(), f.fullTank(), f.missedBefore(), f.notes(),
                    at(f.createdAt()), at(f.updatedAt()), f.motorcycleId(), userId);
        }
    }

    private static <T> List<T> each(List<T> records) {
        return records == null ? List.of() : records;
    }

    private static Timestamp at(Instant instant) {
        return Timestamp.from(instant);
    }
}
