package com.thrddqno.motomate.repository;

import com.thrddqno.motomate.entity.FuelFill;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FuelFillRepository extends JpaRepository<FuelFill, UUID> {
    List<FuelFill> findByMotorcycleIdOrderByDateFilledDescCreatedAtDesc(UUID motorcycleId);

    @Query(value = "SELECT * FROM moto_mate.fuel_fills WHERE id = :id", nativeQuery = true)
    Optional<FuelFill> findByIdIncludingDeleted(@Param("id") UUID id);

    /** Of every bike the user has or had. */
    @Query(value = "SELECT x.* FROM moto_mate.fuel_fills x JOIN moto_mate.motorcycles m ON m.id = x.motorcycle_id " +
            "WHERE m.user_id = :userId AND x.deleted_at IS NULL AND (m.deleted_at IS NOT NULL OR NOT :removedOnly) " +
            "ORDER BY x.created_at DESC, x.id", nativeQuery = true)
    List<FuelFill> findHistory(@Param("userId") UUID userId, @Param("removedOnly") boolean removedOnly);
}
