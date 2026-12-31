package com.thrddqno.motomate.dto.request;

import com.thrddqno.motomate.dto.response.FuelFillResponse;
import com.thrddqno.motomate.dto.response.MotorcycleResponse;
import com.thrddqno.motomate.dto.response.OdometerReadingResponse;
import com.thrddqno.motomate.dto.response.ScheduleResponse;
import com.thrddqno.motomate.dto.response.ServiceLogResponse;
import com.thrddqno.motomate.dto.response.VisitResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * @param serverId   the database the phone last synced with; null when it never has, or from an older app
 * @param checkpoint the one the phone last received; null in the same cases
 * @param history    also return the history of removed bikes, which older apps would show as current
 * @param restore    the phone's own records, to add those this database lacks or has older versions of
 */
public record SyncRequest(
        @NotNull @Size(max = 500) List<@NotNull @Valid Op> ops, UUID serverId, UUID checkpoint, Records restore,
        Boolean history) {

    /**
     * One change made on the phone.
     *
     * @param type        a SyncOpType; text, so one this server does not know is refused alone
     * @param targetId    the record created, edited or deleted; unused for notification settings
     * @param bikeId      the owning bike, when creating a schedule, reading or log
     * @param body        the same body the matching REST endpoint takes
     * @param scheduleIds template ID to schedule ID, for the schedules a new bike starts with
     * @param base        for history entries, see Change; so is force
     */
    public record Op(
            @NotNull UUID id,
            @NotNull String type,
            UUID targetId,
            UUID bikeId,
            @NotNull Instant occurredAt,
            Map<String, Object> body,
            Map<UUID, UUID> scheduleIds,
            Instant base,
            Boolean force) {
    }

    public record Records(
            List<MotorcycleResponse> motorcycles,
            List<ScheduleResponse> schedules,
            List<ServiceLogResponse> serviceLogs,
            List<OdometerReadingResponse> readings,
            List<FuelFillResponse> fuel,
            List<VisitResponse> visits) {
    }
}
