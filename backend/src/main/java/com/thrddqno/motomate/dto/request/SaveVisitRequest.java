package com.thrddqno.motomate.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * A whole visit: services of it that are not listed are deleted.
 *
 * @param total what was paid, if that is not the sum of the costs
 */
public record SaveVisitRequest(
        @NotNull(message = "Date is required") LocalDate dateOfService,
        @NotNull(message = "Odometer is required") @Min(value = 0, message = "Odometer must be 0 or more") Integer mileage,
        @PositiveOrZero(message = "Total must be 0 or more")
        @Digits(integer = 8, fraction = 2, message = "Total can have 2 decimals") BigDecimal total,
        String notes,
        @Size(max = 100, message = "A visit can hold 100 services") List<@NotNull @Valid Service> services,
        @Size(max = 100, message = "A visit can hold 100 other items") List<@NotNull @Valid Other> otherItems) {

    public SaveVisitRequest {
        services = services == null ? List.of() : services;
        otherItems = otherItems == null ? List.of() : otherItems;
    }

    public record Service(
            @NotNull(message = "Service ID is required") UUID id,
            @NotNull(message = "Task is required") UUID scheduleId,
            @PositiveOrZero(message = "Cost must be 0 or more")
            @Digits(integer = 8, fraction = 2, message = "Cost can have 2 decimals") BigDecimal cost,
            String notes) {
    }

    public record Other(
            @NotBlank(message = "Name the other work") @Size(max = 255, message = "The name is too long") String name,
            @PositiveOrZero(message = "Cost must be 0 or more")
            @Digits(integer = 8, fraction = 2, message = "Cost can have 2 decimals") BigDecimal cost,
            String notes) {
    }
}
