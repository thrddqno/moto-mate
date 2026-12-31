package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.response.HistoryResponse;
import com.thrddqno.motomate.service.HistoryService;
import java.util.UUID;
import com.thrddqno.motomate.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/history")
@RequiredArgsConstructor
public class HistoryController {

    private final HistoryService historyService;

    @GetMapping
    public ApiResponse<HistoryResponse> getHistory(@CurrentUser UUID userId) {
        return ApiResponse.success("History retrieved successfully", historyService.getHistory(userId, false));
    }
}
