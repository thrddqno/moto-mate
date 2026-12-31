package com.thrddqno.motomate.service;

import com.thrddqno.motomate.dto.request.SaveFuelRequest;
import com.thrddqno.motomate.dto.response.FuelFillResponse;
import com.thrddqno.motomate.entity.FuelFill;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.FuelFillRepository;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import com.thrddqno.motomate.util.Change;
import com.thrddqno.motomate.util.MaintenanceRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class FuelService {

    private final FuelFillRepository fuelRepository;
    private final MotorcycleRepository motorcycleRepository;
    private final RecalculationService recalculate;
    private final OwnedBikes bikes;

    public List<FuelFillResponse> getFuel(UUID motorcycleId, UUID userId) {
        bikes.get(motorcycleId, userId);
        return fuelRepository.findByMotorcycleIdOrderByDateFilledDescCreatedAtDesc(motorcycleId).stream()
                .map(this::toResponse).toList();
    }

    public List<FuelFillResponse> getHistory(UUID userId, boolean removedOnly) {
        return fuelRepository.findHistory(userId, removedOnly).stream().map(this::toResponse).toList();
    }

    /** Creates or replaces the fill-up with this ID. */
    @Transactional
    public FuelFillResponse saveFuel(UUID motorcycleId, SaveFuelRequest request, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.forEntry(motorcycleId, userId, change);
        MaintenanceRules.requireNotFuture(request.dateFilled());
        FuelFill fill = existing(motorcycleId, change.id());
        if (fill == null) {
            fill = FuelFill.builder().id(change.id()).motorcycle(motorcycle).createdAt(change.at()).build();
        } else {
            change.requireSaveAllowed(fill.getUpdatedAt(), fill.getDeletedAt());
        }
        fill.setMileage(request.mileage());
        fill.setDateFilled(request.dateFilled());
        fill.setLitres(request.litres());
        fill.setPaid(request.paid());
        fill.setFullTank(request.fullTank());
        fill.setMissedBefore(request.missedBefore());
        fill.setNotes(request.notes());
        fill.setUpdatedAt(change.at());
        fill.setDeletedAt(null);
        FuelFill saved = fuelRepository.save(fill);
        recalculate.odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
        return toResponse(saved);
    }

    @Transactional
    public void deleteFuel(UUID motorcycleId, UUID userId, Change change) {
        Motorcycle motorcycle = bikes.get(motorcycleId, userId);
        FuelFill fill = existing(motorcycleId, change.id());
        if (fill == null) {
            throw new ResourceNotFoundException("Fill-up not found");
        }
        if (fill.getDeletedAt() != null) {
            return;
        }
        change.requireDeleteAllowed(fill.getUpdatedAt(), toResponse(fill));
        fill.setDeletedAt(change.at());
        fill.setUpdatedAt(change.at());
        fuelRepository.save(fill);
        recalculate.odometer(motorcycle);
        motorcycleRepository.save(motorcycle);
    }

    private FuelFill existing(UUID motorcycleId, UUID id) {
        FuelFill fill = fuelRepository.findByIdIncludingDeleted(id).orElse(null);
        if (fill != null && !fill.getMotorcycle().getId().equals(motorcycleId)) {
            throw new ResourceNotFoundException("Fill-up not found");
        }
        return fill;
    }

    private FuelFillResponse toResponse(FuelFill f) {
        return new FuelFillResponse(f.getId(), f.getMotorcycle().getId(), f.getMileage(), f.getDateFilled(), f.getLitres(),
                f.getPaid(), f.isFullTank(), f.isMissedBefore(), f.getNotes(), f.getCreatedAt(), f.getUpdatedAt());
    }
}
