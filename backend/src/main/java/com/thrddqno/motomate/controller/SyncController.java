package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.request.SyncRequest;
import com.thrddqno.motomate.dto.response.SyncResponse;
import com.thrddqno.motomate.security.CurrentUser;
import com.thrddqno.motomate.service.SyncService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/sync")
@RequiredArgsConstructor
public class SyncController {

    private final SyncService syncService;

    @PostMapping
    public ApiResponse<SyncResponse> sync(@Valid @RequestBody SyncRequest request, @CurrentUser UUID userId) {
        return ApiResponse.success("Synced successfully", syncService.sync(userId, request));
    }
}
