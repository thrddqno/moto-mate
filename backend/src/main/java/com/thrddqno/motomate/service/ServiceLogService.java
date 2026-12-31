package com.thrddqno.motomate.service;

import com.thrddqno.motomate.util.Change;
import com.thrddqno.motomate.util.MaintenanceRules;
import com.thrddqno.motomate.dto.request.CreateServiceLogRequest;
import com.thrddqno.motomate.dto.response.CursorPageResponse;
import com.thrddqno.motomate.dto.response.PagedResponse;
import com.thrddqno.motomate.dto.response.ServiceLogResponse;
import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.entity.ServiceLog;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.MaintenanceScheduleRepository;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import com.thrddqno.motomate.repository.ServiceLogRepository;
import com.thrddqno.motomate.util.CursorCodec;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ServiceLogService {

    private final ServiceLogRepository serviceLogRepository;
    private final MaintenanceScheduleRepository scheduleRepository;
    private final MotorcycleRepository motorcycleRepository;
    private final RecalculationService recalculate;
    private final OwnedBikes bikes;
    private final VisitService visits;

    public List<ServiceLogResponse> getServiceLogsByMotorcycleId(UUID motorcycleId, UUID userId) {
        motorcycleRepository.findById(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));

        return serviceLogRepository.findByMotorcycleId(motorcycleId).stream()
                .map(this::toResponse)
                .toList();
    }

    public List<ServiceLogResponse> getHistory(UUID userId, boolean removedOnly) {
        return serviceLogRepository.findHistory(userId, removedOnly).stream().map(this::toResponse).toList();
    }

    public PagedResponse<ServiceLogResponse> getServiceLogsPaginated(
            UUID motorcycleId, UUID userId, String templateName, int page, int size) {
        motorcycleRepository.findById(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));

        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "dateOfService"));
        String templatePattern = templatePattern(templateName);
        Page<ServiceLog> serviceLogPage = templatePattern == null
                ? serviceLogRepository.findByMotorcycleIdAndUserId(motorcycleId, userId, pageable)
                : serviceLogRepository.findByMotorcycleIdAndUserIdWithTemplateName(
                        motorcycleId, userId, templatePattern, pageable);

        List<ServiceLogResponse> content = serviceLogPage.getContent().stream()
                .map(this::toResponse)
                .toList();

        return PagedResponse.<ServiceLogResponse>builder()
                .content(content)
                .pageNumber(serviceLogPage.getNumber())
                .pageSize(serviceLogPage.getSize())
                .totalElements(serviceLogPage.getTotalElements())
                .totalPages(serviceLogPage.getTotalPages())
                .first(serviceLogPage.isFirst())
                .last(serviceLogPage.isLast())
                .build();
    }

    public CursorPageResponse<ServiceLogResponse> getServiceLogsKeyset(
            UUID motorcycleId, UUID userId, String templateName, String cursor, int size) {
        motorcycleRepository.findById(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));

        int pageSize = normalizePageSize(size);
        List<ServiceLog> logs = findMotorcycleLogs(motorcycleId, userId, templateName, cursor, pageSize);

        return toCursorPage(logs, pageSize);
    }

    public CursorPageResponse<ServiceLogResponse> getUserServiceLogsKeyset(
            UUID userId, UUID motorcycleId, String templateName, String cursor, int size) {
        int pageSize = normalizePageSize(size);
        List<ServiceLog> logs = findUserLogs(userId, motorcycleId, templateName, cursor, pageSize);

        return toCursorPage(logs, pageSize);
    }

    public ServiceLogResponse getServiceLogById(UUID serviceLogId, UUID userId) {
        ServiceLog serviceLog = serviceLogRepository.findById(serviceLogId)
                .orElseThrow(() -> new ResourceNotFoundException("Service log not found"));

        if (!serviceLog.getMotorcycle().getUser().getId().equals(userId)) {
            throw new ResourceNotFoundException("Service log not found");
        }

        return toResponse(serviceLog);
    }

    @Transactional
    public ServiceLogResponse createServiceLog(UUID motorcycleId, CreateServiceLogRequest request, UUID userId) {
        return saveServiceLog(motorcycleId, request, userId, Change.create(UUID.randomUUID(), Instant.now()));
    }

    /** Creates or replaces the entry with this ID. */
    @Transactional
    public ServiceLogResponse saveServiceLog(UUID motorcycleId, CreateServiceLogRequest request, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.forEntry(motorcycleId, userId, change);
        MaintenanceRules.requireNotFuture(request.getDateOfService());

        // A service done before the phone learned that its task was removed still belongs in the history.
        MaintenanceSchedule schedule = scheduleRepository.findByIdIncludingDeleted(request.getScheduleId())
                .filter(s -> s.getMotorcycle().getId().equals(motorcycleId))
                .orElseThrow(() -> new ResourceNotFoundException("Schedule not found"));
        ServiceLog log = existing(motorcycleId, change.id());
        MaintenanceSchedule previous = log == null ? schedule : log.getSchedule();
        UUID visitId;
        UUID previousVisit = null;
        BigDecimal previousCost = null;
        if (log == null) {
            visitId = visits.place(null, change.id(), motorcycle, request, change.at());
            log = ServiceLog.builder().id(change.id()).createdAt(change.at()).motorcycle(motorcycle).build();
        } else {
            change.requireSaveAllowed(log.getUpdatedAt(), log.getDeletedAt());
            visitId = visits.place(log, change.id(), motorcycle, request, change.at());
            if (log.getDeletedAt() == null && !visitId.equals(log.getVisitId())) {
                previousVisit = log.getVisitId();
                previousCost = log.getCost();
            }
        }
        log.setVisitId(visitId);
        log.setSchedule(schedule);
        log.setTemplate(schedule.getTemplate());
        log.setMileageAtService(request.getMileageAtService());
        log.setDateOfService(request.getDateOfService());
        log.setCost(request.getCost());
        log.setNotes(request.getNotes());
        log.setUpdatedAt(change.at());
        log.setDeletedAt(null);
        ServiceLog saved = serviceLogRepository.save(log);
        visits.left(previousVisit, previousCost, change.at());

        recalculate.afterServices(motorcycle, change.at(), List.of(previous, schedule));
        return toResponse(saved);
    }

    @Transactional
    public void deleteServiceLog(UUID motorcycleId, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.get(motorcycleId, userId);
        ServiceLog log = existing(motorcycleId, change.id());
        if (log == null) {
            throw new ResourceNotFoundException("Service log not found");
        }
        if (log.getDeletedAt() != null) {
            return;
        }
        change.requireDeleteAllowed(log.getUpdatedAt(), toResponse(log));
        log.setDeletedAt(change.at());
        log.setUpdatedAt(change.at());
        serviceLogRepository.save(log);
        visits.left(log.getVisitId(), log.getCost(), change.at());
        recalculate.afterServices(motorcycle, change.at(), List.of(log.getSchedule()));
    }

    private ServiceLog existing(UUID motorcycleId, UUID id) {
        ServiceLog log = serviceLogRepository.findByIdIncludingDeleted(id).orElse(null);
        if (log != null && !log.getMotorcycle().getId().equals(motorcycleId)) {
            throw new ResourceNotFoundException("Service log not found");
        }
        return log;
    }

    private ServiceLogResponse toResponse(ServiceLog serviceLog) {
        return ServiceLogResponse.builder()
                .id(serviceLog.getId())
                .scheduleId(serviceLog.getSchedule().getId())
                .visitId(serviceLog.getVisitId())
                .motorcycleId(serviceLog.getMotorcycle().getId())
                .templateId(serviceLog.getTemplate().getId())
                .templateName(serviceLog.getTemplate().getName())
                .mileageAtService(serviceLog.getMileageAtService())
                .dateOfService(serviceLog.getDateOfService())
                .cost(serviceLog.getCost())
                .notes(serviceLog.getNotes())
                .createdAt(serviceLog.getCreatedAt())
                .updatedAt(serviceLog.getUpdatedAt())
                .build();
    }

    private CursorPageResponse<ServiceLogResponse> toCursorPage(List<ServiceLog> logs, int pageSize) {
        boolean hasMore = logs.size() > pageSize;
        List<ServiceLog> pageItems = hasMore ? logs.subList(0, pageSize) : logs;
        String nextCursor = hasMore ? CursorCodec.encode(pageItems.getLast().getCreatedAt(), pageItems.getLast().getId()) : null;

        return CursorPageResponse.<ServiceLogResponse>builder()
                .content(pageItems.stream().map(this::toResponse).toList())
                .nextCursor(nextCursor)
                .hasMore(hasMore)
                .pageSize(pageSize)
                .build();
    }

    private int normalizePageSize(int size) {
        if (size <= 0) {
            return 20;
        }
        return Math.min(size, 50);
    }

    private List<ServiceLog> findMotorcycleLogs(UUID motorcycleId, UUID userId, String templateName, String cursor, int pageSize) {
        CursorCodec.Cursor after = CursorCodec.decode(cursor);
        String templatePattern = templatePattern(templateName);
        PageRequest pageRequest = PageRequest.of(0, pageSize + 1);

        if (templatePattern == null && after == null) {
            return serviceLogRepository.findByMotorcycleIdKeyset(motorcycleId, userId, pageRequest);
        }

        if (templatePattern == null) {
            return serviceLogRepository.findByMotorcycleIdKeysetAfter(motorcycleId, userId, after.createdAt(), after.id(), pageRequest);
        }

        if (after == null) {
            return serviceLogRepository.findByMotorcycleIdKeysetWithTemplateName(
                    motorcycleId, userId, templatePattern, pageRequest);
        }

        return serviceLogRepository.findByMotorcycleIdKeysetWithTemplateNameAfter(
                motorcycleId, userId, templatePattern, after.createdAt(), after.id(), pageRequest);
    }

    private List<ServiceLog> findUserLogs(UUID userId, UUID motorcycleId, String templateName, String cursor, int pageSize) {
        CursorCodec.Cursor after = CursorCodec.decode(cursor);
        String templatePattern = templatePattern(templateName);
        PageRequest pageRequest = PageRequest.of(0, pageSize + 1);

        if (motorcycleId == null && templatePattern == null && after == null) {
            return serviceLogRepository.findByUserIdKeyset(userId, pageRequest);
        }

        if (motorcycleId != null && templatePattern == null && after == null) {
            return serviceLogRepository.findByUserIdAndMotorcycleIdKeyset(userId, motorcycleId, pageRequest);
        }

        if (motorcycleId == null && templatePattern != null && after == null) {
            return serviceLogRepository.findByUserIdKeysetWithTemplateName(userId, templatePattern, pageRequest);
        }

        if (motorcycleId != null && templatePattern != null && after == null) {
            return serviceLogRepository.findByUserIdAndMotorcycleIdKeysetWithTemplateName(
                    userId, motorcycleId, templatePattern, pageRequest);
        }

        if (motorcycleId == null && templatePattern == null) {
            return serviceLogRepository.findByUserIdKeysetAfter(userId, after.createdAt(), after.id(), pageRequest);
        }

        if (motorcycleId != null && templatePattern == null) {
            return serviceLogRepository.findByUserIdAndMotorcycleIdKeysetAfter(
                    userId, motorcycleId, after.createdAt(), after.id(), pageRequest);
        }

        if (motorcycleId == null) {
            return serviceLogRepository.findByUserIdKeysetWithTemplateNameAfter(
                    userId, templatePattern, after.createdAt(), after.id(), pageRequest);
        }

        return serviceLogRepository.findByUserIdAndMotorcycleIdKeysetWithTemplateNameAfter(
                userId, motorcycleId, templatePattern, after.createdAt(), after.id(), pageRequest);
    }

    private String templatePattern(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return "%" + value.toLowerCase(Locale.ROOT) + "%";
    }
}
