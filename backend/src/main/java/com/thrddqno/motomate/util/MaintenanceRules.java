package com.thrddqno.motomate.util;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/** Mirrored by web/src/local/rules.ts. Both are tested with rules-cases.json. */
public final class MaintenanceRules {

    private MaintenanceRules() {
    }

    /** @param standalone entered by itself, rather than with a service or fill-up */
    public record Reading(LocalDate date, Instant enteredAt, int mileage, boolean standalone) {
    }

    /**
     * The latest reading by date. On the same date one entered by itself replaces the value, while one from a
     * service only raises it, so logging this morning's service later does not lower the odometer.
     */
    public static Optional<Integer> currentOdometer(List<Reading> readings) {
        LocalDate date = null;
        Integer value = null;
        for (Reading r : readings.stream().sorted(Comparator.comparing(Reading::date)
                .thenComparing(Reading::enteredAt).thenComparing(Reading::standalone)).toList()) {
            value = !r.date().equals(date) || r.standalone() ? r.mileage() : Math.max(value, r.mileage());
            date = r.date();
        }
        return Optional.ofNullable(value);
    }

    public static String dueStatus(Integer kmLeft, Integer intervalKm, Long daysLeft, int soonPercent, int soonDays) {
        if ((kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft <= 0)) {
            return "OVERDUE";
        }
        long soonKm = intervalKm == null ? 0 : (long) intervalKm * soonPercent / 100;
        if ((kmLeft != null && kmLeft <= soonKm) || (daysLeft != null && daysLeft <= soonDays)) {
            return "DUE_SOON";
        }
        return "UPCOMING";
    }

    public static Long daysUntil(LocalDate today, LocalDate due) {
        return due == null ? null : ChronoUnit.DAYS.between(today, due);
    }

    public static void requireNotFuture(LocalDate date) {
        if (date.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("The date can't be in the future");
        }
    }
}
