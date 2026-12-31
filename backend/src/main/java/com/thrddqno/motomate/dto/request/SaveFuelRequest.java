package com.thrddqno.motomate.dto.request;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

import java.math.BigDecimal;
import java.time.LocalDate;

public record SaveFuelRequest(
        @NotNull(message = "Odometer is required") @Min(value = 0, message = "Odometer must be 0 or more") Integer mileage,
        @NotNull(message = "Date is required") LocalDate dateFilled,
        @NotNull(message = "Litres are required") @Positive(message = "Litres must be more than 0")
        @Digits(integer = 4, fraction = 3, message = "Litres can have 3 decimals") BigDecimal litres,
        @PositiveOrZero(message = "Paid must be 0 or more")
        @Digits(integer = 8, fraction = 2, message = "Paid can have 2 decimals") BigDecimal paid,
        @NotNull(message = "Full tank or not is required") Boolean fullTank,
        @NotNull(message = "Missed fill-up or not is required") Boolean missedBefore,
        String notes) {
}
