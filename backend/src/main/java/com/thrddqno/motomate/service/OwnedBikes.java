package com.thrddqno.motomate.service;

import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.exception.ConflictException;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import com.thrddqno.motomate.util.Change;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@RequiredArgsConstructor
public class OwnedBikes {

    private final MotorcycleRepository motorcycleRepository;

    public Motorcycle get(UUID motorcycleId, UUID userId) {
        return motorcycleRepository.findById(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));
    }

    /** An entry made before its device learned that the bike was removed is a conflict; forcing it brings the bike back. */
    public Motorcycle forEntry(UUID motorcycleId, UUID userId, Change change) {
        Motorcycle motorcycle = motorcycleRepository.findByIdIncludingDeleted(motorcycleId)
                .filter(m -> m.getUser().getId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("Motorcycle not found"));
        if (motorcycle.getDeletedAt() != null) {
            if (!change.force()) {
                throw new ConflictException("This bike was removed on another device", null);
            }
            motorcycle.setDeletedAt(null);
        }
        return motorcycle;
    }
}
