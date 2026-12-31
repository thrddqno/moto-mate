package com.thrddqno.motomate.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

public record SaveReadingRequest(
        @NotNull(message = "Odometer is required") @Min(value = 0, message = "Odometer must be 0 or more") Integer mileage,
        @NotNull(message = "Date is required") LocalDate dateRead) {
}
