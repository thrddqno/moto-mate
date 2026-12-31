package com.thrddqno.motomate.service;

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

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OdometerService {

    private final OdometerReadingRepository readingRepository;
    private final MotorcycleRepository motorcycleRepository;
    private final RecalculationService recalculate;

    public List<OdometerReadingResponse> getReadings(UUID motorcycleId, UUID userId) {
        bike(motorcycleId, userId);
        return readingRepository.findByMotorcycleIdOrderByDateReadDescCreatedAtDesc(motorcycleId).stream()
                .map(this::toResponse).toList();
    }

    @Transactional
    public OdometerReadingResponse createReading(UUID motorcycleId, SaveReadingRequest request, UUID userId, UUID id, Instant at) {
        MaintenanceRules.requireNotFuture(request.dateRead());
        Motorcycle motorcycle = bike(motorcycleId, userId);
        OdometerReading saved = readingRepository.save(OdometerReading.builder()
                .id(id)
                .motorcycle(motorcycle)
                .mileage(request.mileage())
                .dateRead(request.dateRead())
                .source(OdometerReading.Source.STANDALONE)
                .createdAt(at)
                .updatedAt(at)
                .build());
        recalculate.odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
        return toResponse(saved);
    }

    private Motorcycle bike(UUID motorcycleId, UUID userId) {
        return motorcycleRepository.findById(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));
    }

    private OdometerReadingResponse toResponse(OdometerReading r) {
        return new OdometerReadingResponse(r.getId(), r.getMotorcycle().getId(), r.getMileage(), r.getDateRead(),
                r.getSource(), r.getCreatedAt(), r.getUpdatedAt());
    }
}
