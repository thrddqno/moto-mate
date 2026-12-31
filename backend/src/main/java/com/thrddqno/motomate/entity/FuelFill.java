package com.thrddqno.motomate.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "fuel_fills")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@SQLRestriction("deleted_at IS NULL")
public class FuelFill {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "motorcycle_id", nullable = false)
    private Motorcycle motorcycle;

    @Column(name = "mileage", nullable = false)
    private Integer mileage;

    @Column(name = "date_filled", nullable = false)
    private LocalDate dateFilled;

    @Column(name = "litres", nullable = false)
    private BigDecimal litres;

    @Column(name = "paid")
    private BigDecimal paid;

    @Column(name = "full_tank", nullable = false)
    private boolean fullTank;

    /** A fill-up before this one was not logged. */
    @Column(name = "missed_before", nullable = false)
    private boolean missedBefore;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;
}
