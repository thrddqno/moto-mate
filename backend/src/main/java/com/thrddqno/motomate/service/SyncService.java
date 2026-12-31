package com.thrddqno.motomate.service;

import com.thrddqno.motomate.exception.ConflictException;
import com.thrddqno.motomate.util.Change;
import com.thrddqno.motomate.dto.request.SaveFuelRequest;
import com.thrddqno.motomate.dto.request.SaveReadingRequest;
import com.thrddqno.motomate.dto.request.SaveVisitRequest;
import com.thrddqno.motomate.enums.SyncOpType;
import com.thrddqno.motomate.dto.request.CreateMotorcycleRequest;
import com.thrddqno.motomate.dto.request.CreateScheduleRequest;
import com.thrddqno.motomate.dto.request.CreateServiceLogRequest;
import com.thrddqno.motomate.dto.request.SyncRequest;
import com.thrddqno.motomate.dto.request.UpdateMileageRequest;
import com.thrddqno.motomate.dto.request.UpdateMotorcycleRequest;
import com.thrddqno.motomate.dto.request.UpdateNotificationSettingsRequest;
import com.thrddqno.motomate.dto.request.UpdateScheduleRequest;
import com.thrddqno.motomate.dto.response.MotorcycleResponse;
import com.thrddqno.motomate.dto.response.SyncResponse;
import com.thrddqno.motomate.dto.response.SyncResponse.Result;
import com.thrddqno.motomate.dto.response.SyncResponse.Status;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.exception.SupersededException;
import jakarta.persistence.EntityManager;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/** Replays changes made offline on the phone through the regular services, then returns all current records. */
@Service
@RequiredArgsConstructor
public class SyncService {

    private final MotorcycleService motorcycleService;
    private final ScheduleService scheduleService;
    private final ServiceLogService serviceLogService;
    private final TemplateService templateService;
    private final UserService userService;
    private final OdometerService odometerService;
    private final FuelService fuelService;
    private final VisitService visitService;
    private final SyncStateService state;
    private final RecalculationService recalculate;
    private final HistoryService historyService;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final EntityManager entityManager;
    private final Validator validator;
    private final ObjectMapper objectMapper;

    public SyncResponse sync(UUID userId, SyncRequest request) {
        state.requireMatch(request);
        if (request.restore() != null) {
            state.restore(userId, request.restore());
            recalculate.everything(userId);
        }
        List<Result> results = request.ops().stream().map(op -> replay(op, userId)).toList();

        List<MotorcycleResponse> motorcycles = motorcycleService.getMotorcyclesByUserId(userId);
        return new SyncResponse(
                results,
                motorcycles,
                motorcycles.stream()
                        .flatMap(m -> scheduleService.getSchedulesByMotorcycleId(m.getId(), userId).stream())
                        .toList(),
                motorcycles.stream()
                        .flatMap(m -> serviceLogService.getServiceLogsByMotorcycleId(m.getId(), userId).stream())
                        .toList(),
                motorcycles.stream()
                        .flatMap(m -> odometerService.getReadings(m.getId(), userId).stream())
                        .toList(),
                motorcycles.stream()
                        .flatMap(m -> fuelService.getFuel(m.getId(), userId).stream())
                        .toList(),
                motorcycles.stream()
                        .flatMap(m -> visitService.getVisits(m.getId(), userId).stream())
                        .toList(),
                templateService.getTemplates(userId, null),
                userService.getUserProfile(userId),
                state.deletedIds(userId),
                state.serverId(),
                state.newCheckpoint(),
                Boolean.TRUE.equals(request.history()) ? historyService.getHistory(userId, true) : null);
    }

    private Result replay(SyncRequest.Op op, UUID userId) {
        try {
            transaction.executeWithoutResult(status -> {
                // Waits for a concurrent resend of the same change, so only one of them applies it.
                int inserted = jdbc.update(
                        "INSERT INTO moto_mate.applied_sync_ops (id) VALUES (?) ON CONFLICT DO NOTHING", op.id());
                if (inserted == 1) {
                    apply(op, userId);
                }
            });
            return new Result(op.id(), Status.APPLIED, null, null);
        } catch (SupersededException e) {
            return new Result(op.id(), Status.SUPERSEDED, e.getMessage(), null);
        } catch (ConflictException e) {
            return new Result(op.id(), Status.CONFLICT, e.getMessage(), e.getCurrent());
        } catch (ResourceNotFoundException | IllegalArgumentException e) {
            return new Result(op.id(), Status.REJECTED, e.getMessage(), null);
        } catch (DataIntegrityViolationException | JacksonException e) {
            return new Result(op.id(), Status.REJECTED, "Contains a value the server cannot store", null);
        } finally {
            // The session spans the whole request; without this a rolled-back edit would be flushed by the next one.
            entityManager.clear();
        }
    }

    private void apply(SyncRequest.Op op, UUID userId) {
        Instant now = Instant.now();
        Instant at = op.occurredAt().isAfter(now) ? now : op.occurredAt();

        switch (type(op)) {
            case CREATE_BIKE -> motorcycleService.createMotorcycle(
                    body(op, CreateMotorcycleRequest.class), userId, target(op),
                    op.scheduleIds() == null ? Map.of() : op.scheduleIds(), at);
            case UPDATE_BIKE -> motorcycleService.updateMotorcycle(
                    target(op), body(op, UpdateMotorcycleRequest.class), userId, at);
            case UPDATE_MILEAGE -> {
                Integer mileage = body(op, UpdateMileageRequest.class).getMileage();
                if (mileage == null) {
                    throw new IllegalArgumentException("Mileage is required");
                }
                motorcycleService.updateMileage(target(op), mileage, userId, at);
            }
            case DELETE_BIKE -> motorcycleService.deleteMotorcycle(target(op), userId, at);
            case CREATE_SCHEDULE -> scheduleService.createSchedule(
                    bike(op), body(op, CreateScheduleRequest.class), userId, target(op), at);
            case UPDATE_SCHEDULE -> scheduleService.updateSchedule(
                    target(op), body(op, UpdateScheduleRequest.class), userId, at);
            case DELETE_SCHEDULE -> scheduleService.deleteSchedule(target(op), userId, at);
            case CREATE_LOG, SAVE_LOG -> serviceLogService.saveServiceLog(
                    bike(op), body(op, CreateServiceLogRequest.class), userId, change(op, at));
            case DELETE_LOG -> serviceLogService.deleteServiceLog(bike(op), userId, change(op, at));
            case SAVE_READING -> odometerService.saveReading(
                    bike(op), body(op, SaveReadingRequest.class), userId, change(op, at));
            case DELETE_READING -> odometerService.deleteReading(bike(op), userId, change(op, at));
            case SAVE_FUEL -> fuelService.saveFuel(
                    bike(op), body(op, SaveFuelRequest.class), userId, change(op, at));
            case DELETE_FUEL -> fuelService.deleteFuel(bike(op), userId, change(op, at));
            case SAVE_VISIT -> visitService.saveVisit(
                    bike(op), body(op, SaveVisitRequest.class), userId, change(op, at));
            case DELETE_VISIT -> visitService.deleteVisit(bike(op), userId, change(op, at));
            case UPDATE_NOTIFICATION_SETTINGS -> userService.updateNotificationSettings(
                    userId, body(op, UpdateNotificationSettingsRequest.class), at);
        }
    }

    private SyncOpType type(SyncRequest.Op op) {
        try {
            return SyncOpType.valueOf(op.type());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("The server is too old for this change. Update it, then send it again.");
        }
    }

    private Change change(SyncRequest.Op op, Instant at) {
        return new Change(target(op), at, op.base(), Boolean.TRUE.equals(op.force()));
    }

    private UUID target(SyncRequest.Op op) {
        return required(op.targetId(), "Record ID is required");
    }

    private UUID bike(SyncRequest.Op op) {
        return required(op.bikeId(), "Bike ID is required");
    }

    private UUID required(UUID id, String message) {
        if (id == null) {
            throw new IllegalArgumentException(message);
        }
        return id;
    }

    private <T> T body(SyncRequest.Op op, Class<T> type) {
        T body = objectMapper.convertValue(op.body() == null ? Map.of() : op.body(), type);
        String errors = validator.validate(body).stream()
                .map(ConstraintViolation::getMessage)
                .sorted()
                .collect(Collectors.joining("; "));
        if (!errors.isEmpty()) {
            throw new IllegalArgumentException(errors);
        }
        return body;
    }
}
