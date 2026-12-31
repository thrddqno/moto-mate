package com.thrddqno.motomate.repository;

import com.thrddqno.motomate.entity.MaintenanceSchedule;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MaintenanceScheduleRepository extends JpaRepository<MaintenanceSchedule, UUID> {
    List<MaintenanceSchedule> findByMotorcycleId(UUID motorcycleId);
    List<MaintenanceSchedule> findByMotorcycleIdAndIsActive(UUID motorcycleId, Boolean isActive);

    /** Native, because the entity's own restriction hides deleted rows. */
    @Query(value = "SELECT * FROM moto_mate.maintenance_schedules WHERE id = :id", nativeQuery = true)
    Optional<MaintenanceSchedule> findByIdIncludingDeleted(@Param("id") UUID id);

    @Query("SELECT s FROM MaintenanceSchedule s " +
           "WHERE s.motorcycle.id = :motorcycleId " +
           "ORDER BY s.createdAt DESC, s.id DESC")
    List<MaintenanceSchedule> findByMotorcycleIdKeyset(
            @Param("motorcycleId") UUID motorcycleId,
            Pageable pageable);

    @Query("SELECT s FROM MaintenanceSchedule s " +
           "WHERE s.motorcycle.id = :motorcycleId " +
           "AND (s.createdAt < :cursorCreatedAt OR (s.createdAt = :cursorCreatedAt AND s.id < :cursorId)) " +
           "ORDER BY s.createdAt DESC, s.id DESC")
    List<MaintenanceSchedule> findByMotorcycleIdKeysetAfter(
            @Param("motorcycleId") UUID motorcycleId,
            @Param("cursorCreatedAt") Instant cursorCreatedAt,
            @Param("cursorId") UUID cursorId,
            Pageable pageable);
}
