package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.request.SaveVisitRequest;
import com.thrddqno.motomate.dto.response.VisitResponse;
import com.thrddqno.motomate.security.CurrentUser;
import com.thrddqno.motomate.service.VisitService;
import com.thrddqno.motomate.util.Change;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.UUID;

/** Visits are listed with GET /api/v1/history. */
@RestController
@RequestMapping("/api/v1/motorcycles/{motorcycleId}/visits/{visitId}")
@RequiredArgsConstructor
public class VisitController {

    private final VisitService visitService;

    /** Creates or replaces, so a repeated request cannot add a second visit. */
    @PutMapping
    public ApiResponse<VisitResponse> saveVisit(@PathVariable UUID motorcycleId, @PathVariable UUID visitId,
                                                  @Valid @RequestBody SaveVisitRequest request,
                                                  @RequestParam(required = false) Instant base,
                                                  @RequestParam(defaultValue = "false") boolean force,
                                                  @CurrentUser UUID userId) {
        return ApiResponse.success("Visit saved successfully", visitService.saveVisit(
                motorcycleId, request, userId, new Change(visitId, Instant.now(), base, force)));
    }

    @DeleteMapping
    public ApiResponse<Void> deleteVisit(@PathVariable UUID motorcycleId, @PathVariable UUID visitId,
                                        @RequestParam Instant base,
                                        @RequestParam(defaultValue = "false") boolean force,
                                        @CurrentUser UUID userId) {
        visitService.deleteVisit(motorcycleId, userId, new Change(visitId, Instant.now(), base, force));
        return ApiResponse.success("Visit deleted successfully", null);
    }
}
