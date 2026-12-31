package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.util.Change;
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
                odometerService.saveReading(
                        motorcycleId, request, userId, Change.create(UUID.randomUUID(), Instant.now())));
    }

    @PutMapping("/{readingId}")
    public ApiResponse<OdometerReadingResponse> saveReading(@PathVariable UUID motorcycleId, @PathVariable UUID readingId,
                                                           @Valid @RequestBody SaveReadingRequest request,
                                                           @RequestParam(required = false) Instant base,
                                                           @RequestParam(defaultValue = "false") boolean force,
                                                           @CurrentUser UUID userId) {
        return ApiResponse.success("Reading saved successfully", odometerService.saveReading(
                motorcycleId, request, userId, new Change(readingId, Instant.now(), base, force)));
    }

    @DeleteMapping("/{readingId}")
    public ApiResponse<Void> deleteReading(@PathVariable UUID motorcycleId, @PathVariable UUID readingId,
                                              @RequestParam Instant base,
                                              @RequestParam(defaultValue = "false") boolean force,
                                              @CurrentUser UUID userId) {
        odometerService.deleteReading(motorcycleId, userId, new Change(readingId, Instant.now(), base, force));
        return ApiResponse.success("Reading deleted successfully", null);
    }
}
