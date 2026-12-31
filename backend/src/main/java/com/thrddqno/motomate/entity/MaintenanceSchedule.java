package com.thrddqno.motomate.entity;

import com.thrddqno.motomate.enums.IntervalType;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.SQLRestriction;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "maintenance_schedules")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@SQLRestriction("deleted_at IS NULL")
public class MaintenanceSchedule {

    // Assigned here rather than generated, because records created offline arrive with an ID.
    @Id
    @Builder.Default
    private UUID id = UUID.randomUUID();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "motorcycle_id", nullable = false)
    private Motorcycle motorcycle;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "template_id", nullable = false)
    private MaintenanceTemplate template;

    @Column(name = "interval_type", nullable = false)
    @Enumerated(EnumType.STRING)
    private IntervalType intervalType;

    @Column(name = "interval_mileage")
    private Integer intervalMileage;

    @Column(name = "interval_days")
    private Integer intervalDays;

    @Column(name = "last_service_mileage")
    private Integer lastServiceMileage;

    @Column(name = "last_service_date")
    private LocalDate lastServiceDate;

    /** Where the task counts from while it has no services. Null when that was never recorded. */
    @Column(name = "start_mileage")
    private Integer startMileage;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "next_due_mileage")
    private Integer nextDueMileage;

    @Column(name = "next_due_date")
    private LocalDate nextDueDate;

    @Column(name = "is_active")
    @Builder.Default
    private Boolean isActive = true;

    @Column(name = "notifications_enabled")
    @Builder.Default
    private Boolean notificationsEnabled = true;

    @Column(name = "created_at")
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at")
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @Column(name = "deleted_at")
    private Instant deletedAt;
}
