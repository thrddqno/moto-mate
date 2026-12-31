package com.thrddqno.motomate.dto.response;

import com.thrddqno.motomate.entity.OdometerReading;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record OdometerReadingResponse(
        UUID id, UUID motorcycleId, Integer mileage, LocalDate dateRead, OdometerReading.Source source,
        Instant createdAt, Instant updatedAt) {
}
