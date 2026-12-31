package com.thrddqno.motomate.service;

import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.repository.MaintenanceScheduleRepository;
import com.thrddqno.motomate.util.Change;
import com.thrddqno.motomate.dto.request.SaveReadingRequest;
import com.thrddqno.motomate.dto.response.OdometerReadingResponse;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.entity.OdometerReading;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import com.thrddqno.motomate.repository.OdometerReadingRepository;
import com.thrddqno.motomate.util.MaintenanceRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OdometerService {

    private final OdometerReadingRepository readingRepository;
    private final MotorcycleRepository motorcycleRepository;
    private final MaintenanceScheduleRepository scheduleRepository;
    private final RecalculationService recalculate;
    private final OwnedBikes bikes;

    public List<OdometerReadingResponse> getReadings(UUID motorcycleId, UUID userId) {
        bikes.get(motorcycleId, userId);
        return readingRepository.findByMotorcycleIdOrderByDateReadDescCreatedAtDesc(motorcycleId).stream()
                .map(this::toResponse).toList();
    }

    public List<OdometerReadingResponse> getHistory(UUID userId, boolean removedOnly) {
        return readingRepository.findHistory(userId, removedOnly).stream().map(this::toResponse).toList();
    }

    /** Creates or replaces the reading with this ID. */
    @Transactional
    public OdometerReadingResponse saveReading(UUID motorcycleId, SaveReadingRequest request, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.forEntry(motorcycleId, userId, change);
        MaintenanceRules.requireNotFuture(request.dateRead());
        OdometerReading reading = existing(motorcycleId, change.id());
        if (reading == null) {
            reading = OdometerReading.builder().id(change.id()).motorcycle(motorcycle).createdAt(change.at())
                    .source(OdometerReading.Source.STANDALONE).build();
        } else {
            change.requireSaveAllowed(reading.getUpdatedAt(), reading.getDeletedAt());
            moveStart(motorcycle, reading.getMileage(), request.mileage());
        }
        if (reading.getSource() == OdometerReading.Source.IMPORTED) {
            // Its date was unknown until now.
            reading.setSource(OdometerReading.Source.STANDALONE);
        }
        reading.setMileage(request.mileage());
        reading.setDateRead(request.dateRead());
        reading.setUpdatedAt(change.at());
        reading.setDeletedAt(null);
        OdometerReading saved = readingRepository.save(reading);
        recalculate.odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
        return toResponse(saved);
    }

    @Transactional
    public void deleteReading(UUID motorcycleId, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.get(motorcycleId, userId);
        OdometerReading reading = existing(motorcycleId, change.id());
        if (reading == null) {
            throw new ResourceNotFoundException("Reading not found");
        }
        if (reading.getDeletedAt() != null) {
            return;
        }
        change.requireDeleteAllowed(reading.getUpdatedAt(), toResponse(reading));
        reading.setDeletedAt(change.at());
        reading.setUpdatedAt(change.at());
        readingRepository.save(reading);
        recalculate.odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
    }

    private OdometerReading existing(UUID motorcycleId, UUID id) {
        OdometerReading reading = readingRepository.findByIdIncludingDeleted(id).orElse(null);
        if (reading != null && !reading.getMotorcycle().getId().equals(motorcycleId)) {
            throw new ResourceNotFoundException("Reading not found");
        }
        return reading;
    }

    /** Tasks that started counting from a mistyped reading follow its correction. */
    private void moveStart(Motorcycle motorcycle, Integer from, Integer to) {
        if (from.equals(to)) {
            return;
        }
        if (from.equals(motorcycle.getInitialMileage())) {
            motorcycle.setInitialMileage(to);
        }
        for (MaintenanceSchedule schedule : scheduleRepository.findByMotorcycleId(motorcycle.getId())) {
            if (from.equals(schedule.getStartMileage())) {
                schedule.setStartMileage(to);
                recalculate.lastDone(schedule);
                scheduleRepository.save(schedule);
            }
        }
    }

    private OdometerReadingResponse toResponse(OdometerReading r) {
        return new OdometerReadingResponse(r.getId(), r.getMotorcycle().getId(), r.getMileage(), r.getDateRead(),
                r.getSource(), r.getCreatedAt(), r.getUpdatedAt());
    }
}
