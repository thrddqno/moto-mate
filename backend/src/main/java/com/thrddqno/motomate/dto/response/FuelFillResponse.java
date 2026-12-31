package com.thrddqno.motomate.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record FuelFillResponse(
        UUID id, UUID motorcycleId, Integer mileage, LocalDate dateFilled, BigDecimal litres, BigDecimal paid,
        boolean fullTank, boolean missedBefore, String notes, Instant createdAt, Instant updatedAt) {
}
