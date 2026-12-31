package com.thrddqno.motomate.repository;

import com.thrddqno.motomate.entity.OdometerReading;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface OdometerReadingRepository extends JpaRepository<OdometerReading, UUID> {
    List<OdometerReading> findByMotorcycleIdOrderByDateReadDescCreatedAtDesc(UUID motorcycleId);
}
