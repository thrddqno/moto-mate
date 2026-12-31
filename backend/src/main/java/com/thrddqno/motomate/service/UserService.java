package com.thrddqno.motomate.service;

import org.springframework.jdbc.core.JdbcTemplate;
import com.thrddqno.motomate.dto.request.SyncProfileRequest;
import com.thrddqno.motomate.dto.request.UpdateNotificationSettingsRequest;
import com.thrddqno.motomate.dto.response.UserProfileResponse;
import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.exception.SupersededException;
import com.thrddqno.motomate.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final JdbcTemplate jdbc;

    public UserProfileResponse getUserProfile(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        
        return toResponse(user);
    }

    @Transactional
    public UserProfileResponse syncProfile(UUID userId, SyncProfileRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        if (request.getDisplayName() != null) {
            user.setDisplayName(request.getDisplayName());
        }
        if (request.getEmail() != null) {
            user.setEmail(request.getEmail());
        }
        if (request.getUnitPreference() != null) {
            String pref = request.getUnitPreference();
            if (pref.equals("km") || pref.equals("mi")) {
                user.setUnitPreference(pref);
            }
        }
        user.setUpdatedAt(Instant.now());
        userRepository.save(user);

        return toResponse(user);
    }

    @Transactional
    public UserProfileResponse updateNotificationSettings(UUID userId, UpdateNotificationSettingsRequest request) {
        return updateNotificationSettings(userId, request, Instant.now());
    }

    @Transactional
    public UserProfileResponse updateNotificationSettings(UUID userId, UpdateNotificationSettingsRequest request, Instant at) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        
        if (user.getUpdatedAt().isAfter(at)) {
            throw new SupersededException();
        }

        if (request.getReminderThresholdDays() != null) {
            user.setReminderThresholdDays(request.getReminderThresholdDays());
        }
        
        if (request.getReminderThresholdPercent() != null) {
            user.setReminderThresholdPercent(request.getReminderThresholdPercent());
        }
        
        user.setUpdatedAt(at);
        userRepository.save(user);
        
        return toResponse(user);
    }

    private UserProfileResponse toResponse(User user) {
        UserProfileResponse response = UserProfileResponse.builder()
                .email(user.getEmail())
                .displayName(user.getDisplayName())
                .unitPreference(user.getUnitPreference())
                .reminderDigestTime(user.getReminderDigestTime())
                .reminderThresholdDays(user.getReminderThresholdDays())
                .reminderThresholdPercent(user.getReminderThresholdPercent())
                .build();
        jdbc.query("SELECT finished_at, size_bytes FROM moto_mate.backup_runs ORDER BY finished_at DESC LIMIT 1", row -> {
            response.setLastBackupAt(row.getTimestamp("finished_at").toInstant());
            response.setLastBackupBytes(row.getLong("size_bytes"));
        });
        return response;
    }
}
