package com.thrddqno.motomate.dto.request;

import com.thrddqno.motomate.enums.SyncOpType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record SyncRequest(@NotNull @Size(max = 500) List<@NotNull @Valid Op> ops) {

    /**
     * One change made on the phone.
     *
     * @param targetId    the record created, edited or deleted; unused for notification settings
     * @param bikeId      the owning bike, when creating a schedule or log
     * @param body        the same body the matching REST endpoint takes
     * @param scheduleIds template ID to schedule ID, for the schedules a new bike starts with
     */
    public record Op(
            @NotNull UUID id,
            @NotNull SyncOpType type,
            UUID targetId,
            UUID bikeId,
            @NotNull Instant occurredAt,
            Map<String, Object> body,
            Map<UUID, UUID> scheduleIds) {
    }
}
