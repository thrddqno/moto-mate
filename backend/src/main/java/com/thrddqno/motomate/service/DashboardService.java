package com.thrddqno.motomate.service;

import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.exception.ResourceNotFoundException;
import com.thrddqno.motomate.repository.UserRepository;
import com.thrddqno.motomate.util.MaintenanceRules;
import com.thrddqno.motomate.dto.response.DashboardItem;
import com.thrddqno.motomate.dto.response.DashboardResponse;
import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.entity.Motorcycle;
import com.thrddqno.motomate.enums.IntervalType;
import com.thrddqno.motomate.repository.MaintenanceScheduleRepository;
import com.thrddqno.motomate.repository.MotorcycleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private final MaintenanceScheduleRepository scheduleRepository;
    private final MotorcycleRepository motorcycleRepository;

    private final UserRepository userRepository;

    public DashboardResponse getDashboard(UUID userId) {
        List<Motorcycle> motorcycles = motorcycleRepository.findByUserIdAndIsActive(userId, true);
        List<MaintenanceSchedule> allSchedules = new ArrayList<>();

        for (Motorcycle motorcycle : motorcycles) {
            List<MaintenanceSchedule> schedules = scheduleRepository.findByMotorcycleIdAndIsActive(motorcycle.getId(), true);
            allSchedules.addAll(schedules);
        }

        List<DashboardItem> overdue = new ArrayList<>();
        List<DashboardItem> dueSoon = new ArrayList<>();
        List<DashboardItem> upcoming = new ArrayList<>();

        User owner = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        LocalDate today = LocalDate.now();

        for (MaintenanceSchedule schedule : allSchedules) {
            DashboardItem item = buildDashboardItem(schedule, today, owner);
            String status = item.getStatus();

            switch (status) {
                case "OVERDUE" -> overdue.add(item);
                case "DUE_SOON" -> dueSoon.add(item);
                default -> upcoming.add(item);
            }
        }

        return DashboardResponse.builder()
                .totalBikes(motorcycles.size())
                .totalActiveSchedules(allSchedules.size())
                .overdue(overdue)
                .dueSoon(dueSoon)
                .upcoming(upcoming)
                .build();
    }

    private DashboardItem buildDashboardItem(MaintenanceSchedule schedule, LocalDate today, User owner) {
        Motorcycle motorcycle = schedule.getMotorcycle();
        Integer currentMileage = motorcycle.getCurrentMileage();

        Integer milesRemaining = schedule.getIntervalType() == IntervalType.DATE || schedule.getNextDueMileage() == null
                ? null : schedule.getNextDueMileage() - currentMileage;
        Long daysRemaining = schedule.getIntervalType() == IntervalType.MILEAGE
                ? null : MaintenanceRules.daysUntil(today, schedule.getNextDueDate());
        String status = MaintenanceRules.dueStatus(milesRemaining, schedule.getIntervalMileage(), daysRemaining,
                owner.getReminderThresholdPercent(), owner.getReminderThresholdDays());

        return DashboardItem.builder()
                .scheduleId(schedule.getId())
                .motorcycleId(motorcycle.getId())
                .motorcycleName(motorcycle.getName())
                .templateId(schedule.getTemplate().getId())
                .templateName(schedule.getTemplate().getName())
                .categoryName(schedule.getTemplate().getCategory().name())
                .intervalMileage(schedule.getIntervalMileage())
                .intervalDays(schedule.getIntervalDays())
                .nextDueMileage(schedule.getNextDueMileage())
                .nextDueDate(schedule.getNextDueDate())
                .currentMileage(currentMileage)
                .currentDate(today)
                .status(status)
                .milesRemaining(milesRemaining)
                .daysRemaining(daysRemaining)
                .build();
    }
}
