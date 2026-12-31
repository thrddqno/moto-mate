package com.thrddqno.motomate.dto.response;

import java.util.List;
import java.util.UUID;

/**
 * Outcome of each change, plus every current record so the phone can replace its copy.
 *
 * @param removed the history of removed bikes, when asked for; null otherwise
 */
public record SyncResponse(
        List<Result> results,
        List<MotorcycleResponse> motorcycles,
        List<ScheduleResponse> schedules,
        List<ServiceLogResponse> serviceLogs,
        List<OdometerReadingResponse> readings,
        List<FuelFillResponse> fuel,
        List<VisitResponse> visits,
        List<TemplateResponse> templates,
        UserProfileResponse profile,
        List<UUID> deletedIds,
        UUID serverId,
        UUID checkpoint,
        HistoryResponse removed) {

    public enum Status { APPLIED, SUPERSEDED, REJECTED, CONFLICT }

    /** @param current with CONFLICT, the entry as the server has it; null if deleted */
    public record Result(UUID id, Status status, String message, Object current) {
    }
}
