package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.request.SaveReadingRequest;
import com.thrddqno.motomate.dto.response.OdometerReadingResponse;
import com.thrddqno.motomate.security.CurrentUser;
import com.thrddqno.motomate.service.OdometerService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/motorcycles/{motorcycleId}/readings")
@RequiredArgsConstructor
public class OdometerController {

    private final OdometerService odometerService;

    @GetMapping
    public ApiResponse<List<OdometerReadingResponse>> getReadings(@PathVariable UUID motorcycleId, @CurrentUser UUID userId) {
        return ApiResponse.success("Readings retrieved successfully", odometerService.getReadings(motorcycleId, userId));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<OdometerReadingResponse> createReading(@PathVariable UUID motorcycleId,
                                                              @Valid @RequestBody SaveReadingRequest request,
                                                              @CurrentUser UUID userId) {
        return ApiResponse.success("Reading saved successfully",
                odometerService.createReading(motorcycleId, request, userId, UUID.randomUUID(), Instant.now()));
    }
}
