package com.thrddqno.motomate.service;

import com.thrddqno.motomate.dto.request.CreateServiceLogRequest;
import com.thrddqno.motomate.dto.request.SaveVisitRequest;
import com.thrddqno.motomate.dto.response.VisitResponse;
import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.entity.ServiceLog;
import com.thrddqno.motomate.entity.ServiceVisit;
import com.thrddqno.motomate.exception.ConflictException;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.MaintenanceScheduleRepository;
import com.thrddqno.motomate.repository.ServiceLogRepository;
import com.thrddqno.motomate.repository.ServiceVisitRepository;
import com.thrddqno.motomate.util.Change;
import com.thrddqno.motomate.util.MaintenanceRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class VisitService {

    private final ServiceVisitRepository visitRepository;
    private final ServiceLogRepository logRepository;
    private final MaintenanceScheduleRepository scheduleRepository;
    private final RecalculationService recalculate;
    private final OwnedBikes bikes;

    public List<VisitResponse> getVisits(UUID motorcycleId, UUID userId) {
        bikes.get(motorcycleId, userId);
        return visitRepository.findByMotorcycleId(motorcycleId).stream().map(this::toResponse).toList();
    }

    public List<VisitResponse> getHistory(UUID userId, boolean removedOnly) {
        return visitRepository.findHistory(userId, removedOnly).stream().map(this::toResponse).toList();
    }

    /** Creates or replaces the visit with this ID, together with its services. */
    @Transactional
    public VisitResponse saveVisit(UUID motorcycleId, SaveVisitRequest request, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.forEntry(motorcycleId, userId, change);
        MaintenanceRules.requireNotFuture(request.dateOfService());
        if (request.services().isEmpty() && request.otherItems().isEmpty()) {
            throw new IllegalArgumentException("Choose at least one task, or name the other work");
        }
        ServiceVisit visit = existing(motorcycleId, change.id());
        if (visit == null) {
            visit = ServiceVisit.builder().id(change.id()).motorcycle(motorcycle).createdAt(change.at()).build();
        } else {
            change.requireSaveAllowed(visit.getUpdatedAt(), visit.getDeletedAt());
        }
        visit.setDateOfService(request.dateOfService());
        visit.setMileage(request.mileage());
        visit.setTotal(ownTotal(request));
        visit.setNotes(request.notes());
        visit.getOtherItems().clear();
        for (SaveVisitRequest.Other o : request.otherItems()) {
            visit.getOtherItems().add(new ServiceVisit.OtherItem(o.name(), o.cost(), o.notes()));
        }
        visit.setUpdatedAt(change.at());
        visit.setDeletedAt(null);
        // Before its services, which refer to it.
        visit = visitRepository.saveAndFlush(visit);

        List<MaintenanceSchedule> touched = saveServices(visit, request.services(), change);
        recalculate.afterServices(motorcycle, change.at(), touched);
        return toResponse(visit);
    }

    /** Adds, changes and removes services until the visit has exactly these. Returns every task that is affected. */
    private List<MaintenanceSchedule> saveServices(ServiceVisit visit, List<SaveVisitRequest.Service> services, Change change) {
        UUID motorcycleId = visit.getMotorcycle().getId();
        List<ServiceLog> before = logRepository.findByVisitId(visit.getId());
        List<MaintenanceSchedule> touched = new ArrayList<>();
        Set<UUID> kept = new HashSet<>();
        for (SaveVisitRequest.Service s : services) {
            if (!kept.add(s.id())) {
                throw new IllegalArgumentException("A service is listed twice");
            }
            MaintenanceSchedule schedule = scheduleRepository.findByIdIncludingDeleted(s.scheduleId())
                    .filter(x -> x.getMotorcycle().getId().equals(motorcycleId))
                    .orElseThrow(() -> new ResourceNotFoundException("Schedule not found"));
            touched.add(schedule);
            ServiceLog log = logRepository.findByIdIncludingDeleted(s.id()).orElse(null);
            if (log == null) {
                log = ServiceLog.builder().id(s.id()).motorcycle(visit.getMotorcycle()).createdAt(change.at()).build();
            } else {
                if (!log.getMotorcycle().getId().equals(motorcycleId)) {
                    throw new ResourceNotFoundException("Service log not found");
                }
                if (log.getDeletedAt() != null && !change.force()) {
                    throw new ConflictException("A service of this visit was deleted on another device", toResponse(visit));
                }
                touched.add(log.getSchedule());
                if (log.getDeletedAt() == null && log.getVisitId() != null && !log.getVisitId().equals(visit.getId())) {
                    UUID previous = log.getVisitId();
                    log.setVisitId(visit.getId());
                    logRepository.saveAndFlush(log);
                    left(previous, log.getCost(), change.at());
                }
            }
            log.setVisitId(visit.getId());
            log.setSchedule(schedule);
            log.setTemplate(schedule.getTemplate());
            log.setDateOfService(visit.getDateOfService());
            log.setMileageAtService(visit.getMileage());
            log.setCost(s.cost());
            log.setNotes(s.notes());
            log.setUpdatedAt(change.at());
            log.setDeletedAt(null);
            logRepository.save(log);
        }
        for (ServiceLog log : before) {
            if (!kept.contains(log.getId())) {
                touched.add(log.getSchedule());
                delete(log, change.at());
            }
        }
        return touched;
    }

    @Transactional
    public void deleteVisit(UUID motorcycleId, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.get(motorcycleId, userId);
        ServiceVisit visit = existing(motorcycleId, change.id());
        if (visit == null) {
            throw new ResourceNotFoundException("Visit not found");
        }
        if (visit.getDeletedAt() != null) {
            return;
        }
        change.requireDeleteAllowed(visit.getUpdatedAt(), toResponse(visit));
        List<ServiceLog> logs = logRepository.findByVisitId(visit.getId());
        logs.forEach(log -> delete(log, change.at()));
        delete(visit, change.at());
        recalculate.afterServices(motorcycle, change.at(), logs.stream().map(ServiceLog::getSchedule).toList());
    }

    /**
     * Finds the visit for a service that is saved by itself, as phones from before visits do.
     *
     * @param before the service as it was, or null for a new one
     */
    UUID place(ServiceLog before, UUID logId, Motorcycle motorcycle, CreateServiceLogRequest request, Instant at) {
        ServiceVisit visit = before == null || before.getVisitId() == null ? null
                : visitRepository.findByIdIncludingDeleted(before.getVisitId()).orElse(null);
        BigDecimal had = before == null || before.getDeletedAt() != null ? null : before.getCost();
        if (visit != null) {
            boolean alone = visit.getOtherItems().isEmpty()
                    && logRepository.findByVisitId(visit.getId()).stream().allMatch(l -> l.getId().equals(logId));
            boolean samePlace = visit.getDateOfService().equals(request.getDateOfService())
                    && visit.getMileage().equals(request.getMileageAtService());
            if (alone || (samePlace && visit.getDeletedAt() == null)) {
                visit.setTotal(visit.getDeletedAt() != null ? null : moved(visit.getTotal(), had, request.getCost()));
                visit.setDateOfService(request.getDateOfService());
                visit.setMileage(request.getMileageAtService());
                visit.setDeletedAt(null);
                touch(visit, at);
                return visitRepository.saveAndFlush(visit).getId();
            }
        }
        // The visit may have taken the ID of its first service.
        UUID id = visitRepository.findByIdIncludingDeleted(logId).isEmpty() ? logId : UUID.randomUUID();
        return visitRepository.saveAndFlush(ServiceVisit.builder().id(id).motorcycle(motorcycle)
                .dateOfService(request.getDateOfService()).mileage(request.getMileageAtService())
                .createdAt(at).updatedAt(at).build()).getId();
    }

    /** After a service was deleted or moved away. A visit with nothing left goes too. */
    void left(UUID visitId, BigDecimal cost, Instant at) {
        ServiceVisit visit = visitId == null ? null : visitRepository.findById(visitId).orElse(null);
        if (visit == null) {
            return;
        }
        if (visit.getOtherItems().isEmpty() && logRepository.findByVisitId(visitId).isEmpty()) {
            delete(visit, at);
            return;
        }
        visit.setTotal(moved(visit.getTotal(), cost, null));
        touch(visit, at);
        visitRepository.save(visit);
    }

    /** What is not itemised stays the same when one cost changes. */
    private static BigDecimal moved(BigDecimal total, BigDecimal from, BigDecimal to) {
        return total == null ? null : total.subtract(orZero(from)).add(orZero(to)).max(BigDecimal.ZERO);
    }

    private static BigDecimal orZero(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private static BigDecimal ownTotal(SaveVisitRequest request) {
        List<BigDecimal> costs = Stream.concat(request.services().stream().map(SaveVisitRequest.Service::cost),
                request.otherItems().stream().map(SaveVisitRequest.Other::cost)).filter(Objects::nonNull).toList();
        BigDecimal sum = costs.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        return request.total() != null && !costs.isEmpty() && request.total().compareTo(sum) == 0 ? null : request.total();
    }

    private void delete(ServiceLog log, Instant at) {
        log.setDeletedAt(at);
        log.setUpdatedAt(at);
        logRepository.save(log);
    }

    private void delete(ServiceVisit visit, Instant at) {
        visit.setDeletedAt(at);
        touch(visit, at);
        visitRepository.save(visit);
    }

    private static void touch(ServiceVisit visit, Instant at) {
        if (visit.getUpdatedAt().isBefore(at)) {
            visit.setUpdatedAt(at);
        }
    }

    private ServiceVisit existing(UUID motorcycleId, UUID id) {
        ServiceVisit visit = visitRepository.findByIdIncludingDeleted(id).orElse(null);
        if (visit != null && !visit.getMotorcycle().getId().equals(motorcycleId)) {
            throw new ResourceNotFoundException("Visit not found");
        }
        return visit;
    }

    private VisitResponse toResponse(ServiceVisit v) {
        return new VisitResponse(v.getId(), v.getMotorcycle().getId(), v.getDateOfService(), v.getMileage(), v.getTotal(),
                v.getNotes(), List.copyOf(v.getOtherItems()), v.getCreatedAt(), v.getUpdatedAt());
    }
}
