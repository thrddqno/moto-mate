package com.thrddqno.motomate.dto.response;

import java.util.List;
import java.util.UUID;

/** Outcome of each change, plus every current record so the phone can replace its copy. */
public record SyncResponse(
        List<Result> results,
        List<MotorcycleResponse> motorcycles,
        List<ScheduleResponse> schedules,
        List<ServiceLogResponse> serviceLogs,
        List<TemplateResponse> templates,
        UserProfileResponse profile) {

    public enum Status { APPLIED, SUPERSEDED, REJECTED }

    public record Result(UUID id, Status status, String message) {
    }
}
