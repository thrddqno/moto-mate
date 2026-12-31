package com.thrddqno.motomate.service;

import com.thrddqno.motomate.dto.response.HistoryResponse;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class HistoryService {

    private final MotorcycleService motorcycleService;
    private final ServiceLogService serviceLogService;
    private final OdometerService odometerService;
    private final FuelService fuelService;
    private final VisitService visitService;

    /** @param removedOnly leaves out the bikes still in use, which a phone already receives */
    public HistoryResponse getHistory(UUID userId, boolean removedOnly) {
        return new HistoryResponse(
                motorcycleService.getRemovedMotorcycles(userId),
                serviceLogService.getHistory(userId, removedOnly),
                odometerService.getHistory(userId, removedOnly),
                fuelService.getHistory(userId, removedOnly),
                visitService.getHistory(userId, removedOnly));
    }
}
