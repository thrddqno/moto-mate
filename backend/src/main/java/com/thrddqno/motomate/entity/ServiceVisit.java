package com.thrddqno.motomate.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Everything done to a bike at one time. Its services point here and have the same date and odometer. */
@Entity
@Table(name = "service_visits")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@SQLRestriction("deleted_at IS NULL")
public class ServiceVisit {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "motorcycle_id", nullable = false)
    private Motorcycle motorcycle;

    @Column(name = "date_of_service", nullable = false)
    private LocalDate dateOfService;

    @Column(name = "mileage", nullable = false)
    private Integer mileage;

    /** Null when it is just the sum of the costs. */
    @Column(name = "total")
    private BigDecimal total;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @ElementCollection
    @CollectionTable(name = "visit_other_items", joinColumns = @JoinColumn(name = "visit_id"))
    @OrderColumn(name = "position")
    @Builder.Default
    private List<OtherItem> otherItems = new ArrayList<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    /** Work that is not on the schedule. */
    @Embeddable
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class OtherItem {
        @Column(name = "name", nullable = false)
        private String name;

        @Column(name = "cost")
        private BigDecimal cost;

        @Column(name = "notes", columnDefinition = "TEXT")
        private String notes;
    }
}
