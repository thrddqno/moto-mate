package com.thrddqno.motomate.repository;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import com.thrddqno.motomate.entity.OdometerReading;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OdometerReadingRepository extends JpaRepository<OdometerReading, UUID> {
    List<OdometerReading> findByMotorcycleIdOrderByDateReadDescCreatedAtDesc(UUID motorcycleId);

    @Query(value = "SELECT * FROM moto_mate.odometer_readings WHERE id = :id", nativeQuery = true)
    Optional<OdometerReading> findByIdIncludingDeleted(@Param("id") UUID id);
}
