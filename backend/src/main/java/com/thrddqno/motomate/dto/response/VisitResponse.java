package com.thrddqno.motomate.dto.response;

import com.thrddqno.motomate.entity.ServiceVisit;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Its services are the logs with this visitId.
 *
 * @param total null when it is the sum of the costs
 */
public record VisitResponse(
        UUID id, UUID motorcycleId, LocalDate dateOfService, Integer mileage, BigDecimal total, String notes,
        List<ServiceVisit.OtherItem> otherItems, Instant createdAt, Instant updatedAt) {
}
