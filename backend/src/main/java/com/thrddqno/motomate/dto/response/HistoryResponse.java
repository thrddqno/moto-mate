package com.thrddqno.motomate.dto.response;

import java.util.List;

/** Entries of the listed bikes, including removed ones, whose history stays readable. */
public record HistoryResponse(
        List<MotorcycleResponse> removedBikes,
        List<ServiceLogResponse> serviceLogs,
        List<OdometerReadingResponse> readings,
        List<FuelFillResponse> fuel,
        List<VisitResponse> visits) {
}
