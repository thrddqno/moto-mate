package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.request.SaveFuelRequest;
import com.thrddqno.motomate.dto.response.FuelFillResponse;
import com.thrddqno.motomate.security.CurrentUser;
import com.thrddqno.motomate.service.FuelService;
import com.thrddqno.motomate.util.Change;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.UUID;

/** Fill-ups are listed with GET /api/v1/history. */
@RestController
@RequestMapping("/api/v1/motorcycles/{motorcycleId}/fuel/{fuelId}")
@RequiredArgsConstructor
public class FuelController {

    private final FuelService fuelService;

    /** Creates or replaces, so a repeated request cannot add a second fill-up. */
    @PutMapping
    public ApiResponse<FuelFillResponse> saveFuel(@PathVariable UUID motorcycleId, @PathVariable UUID fuelId,
                                                  @Valid @RequestBody SaveFuelRequest request,
                                                  @RequestParam(required = false) Instant base,
                                                  @RequestParam(defaultValue = "false") boolean force,
                                                  @CurrentUser UUID userId) {
        return ApiResponse.success("Fill-up saved successfully", fuelService.saveFuel(
                motorcycleId, request, userId, new Change(fuelId, Instant.now(), base, force)));
    }

    @DeleteMapping
    public ApiResponse<Void> deleteFuel(@PathVariable UUID motorcycleId, @PathVariable UUID fuelId,
                                        @RequestParam Instant base,
                                        @RequestParam(defaultValue = "false") boolean force,
                                        @CurrentUser UUID userId) {
        fuelService.deleteFuel(motorcycleId, userId, new Change(fuelId, Instant.now(), base, force));
        return ApiResponse.success("Fill-up deleted successfully", null);
    }
}
