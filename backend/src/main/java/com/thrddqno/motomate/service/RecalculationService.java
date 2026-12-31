package com.thrddqno.motomate.service;

import com.thrddqno.motomate.repository.FuelFillRepository;
import com.thrddqno.motomate.repository.MaintenanceScheduleRepository;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import java.util.UUID;
import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.entity.ServiceLog;
import com.thrddqno.motomate.enums.IntervalType;
import com.thrddqno.motomate.repository.OdometerReadingRepository;
import com.thrddqno.motomate.repository.ServiceLogRepository;
import com.thrddqno.motomate.repository.ServiceVisitRepository;
import com.thrddqno.motomate.util.MaintenanceRules;
import com.thrddqno.motomate.util.MaintenanceRules.Reading;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/** Works out stored values again from the records that remain after a change. */
@Service
@RequiredArgsConstructor
public class RecalculationService {

    private final OdometerReadingRepository readingRepository;
    private final ServiceLogRepository serviceLogRepository;
    private final MotorcycleRepository motorcycleRepository;
    private final MaintenanceScheduleRepository scheduleRepository;
    private final FuelFillRepository fuelRepository;
    private final ServiceVisitRepository visitRepository;

    /** Leaves updatedAt alone, so a reading never competes with an edit of the bike's details. */
    public void odometer(Motorcycle motorcycle) {
        Stream<Reading> standalone = readingRepository
                .findByMotorcycleIdOrderByDateReadDescCreatedAtDesc(motorcycle.getId()).stream()
                .map(r -> new Reading(r.getDateRead(), r.getCreatedAt(), r.getMileage(), true));
        Stream<Reading> services = serviceLogRepository.findByMotorcycleId(motorcycle.getId()).stream()
                .map(l -> new Reading(l.getDateOfService(), l.getCreatedAt(), l.getMileageAtService(), false));
        Stream<Reading> fuel = fuelRepository.findByMotorcycleIdOrderByDateFilledDescCreatedAtDesc(motorcycle.getId()).stream()
                .map(f -> new Reading(f.getDateFilled(), f.getCreatedAt(), f.getMileage(), false));
        // Also those with only other work, which have no service.
        Stream<Reading> visits = visitRepository.findByMotorcycleId(motorcycle.getId()).stream()
                .map(v -> new Reading(v.getDateOfService(), v.getCreatedAt(), v.getMileage(), false));
        motorcycle.setCurrentMileage(MaintenanceRules
                .currentOdometer(Stream.of(standalone, services, visits, fuel).flatMap(s -> s).toList())
                .orElse(motorcycle.getInitialMileage()));
    }

    /** After services were added, changed or deleted. */
    public void afterServices(Motorcycle motorcycle, Instant at, List<MaintenanceSchedule> touched) {
        for (UUID id : touched.stream().map(MaintenanceSchedule::getId).distinct().toList()) {
            // By ID, because the task may be removed, and then the log's own reference cannot be read.
            MaintenanceSchedule schedule = scheduleRepository.findByIdIncludingDeleted(id).orElseThrow();
            lastDone(schedule);
            if (schedule.getUpdatedAt().isBefore(at)) {
                schedule.setUpdatedAt(at);
            }
            scheduleRepository.save(schedule);
        }
        odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
    }

    /** Last done is the latest service by date; with none left, the task counts from where it started. */
    public void lastDone(MaintenanceSchedule schedule) {
        serviceLogRepository.findByScheduleId(schedule.getId()).stream()
                .max(Comparator.comparing(ServiceLog::getDateOfService).thenComparing(ServiceLog::getCreatedAt))
                .ifPresentOrElse(last -> {
                    schedule.setLastServiceMileage(last.getMileageAtService());
                    schedule.setLastServiceDate(last.getDateOfService());
                }, () -> {
                    schedule.setLastServiceMileage(schedule.getStartMileage());
                    schedule.setLastServiceDate(schedule.getStartDate());
                });
        nextDue(schedule);
    }

    @Transactional
    public void everything(UUID userId) {
        for (Motorcycle motorcycle : motorcycleRepository.findByUserId(userId)) {
            odometer(motorcycle);
            motorcycleRepository.save(motorcycle);
            for (MaintenanceSchedule schedule : scheduleRepository.findByMotorcycleId(motorcycle.getId())) {
                lastDone(schedule);
                scheduleRepository.save(schedule);
            }
        }
    }

    public void nextDue(MaintenanceSchedule s) {
        if (s.getIntervalType() != IntervalType.DATE && s.getIntervalMileage() != null) {
            s.setNextDueMileage(s.getLastServiceMileage() == null ? null : s.getLastServiceMileage() + s.getIntervalMileage());
        }
        if (s.getIntervalType() != IntervalType.MILEAGE && s.getIntervalDays() != null) {
            s.setNextDueDate(s.getLastServiceDate() == null ? null : s.getLastServiceDate().plusDays(s.getIntervalDays()));
        }
    }
}
