package com.thrddqno.motomate.util;

import com.thrddqno.motomate.entity.MaintenanceSchedule;
import com.thrddqno.motomate.entity.ServiceLog;
import com.thrddqno.motomate.enums.IntervalType;
import com.thrddqno.motomate.repository.ServiceLogRepository;
import com.thrddqno.motomate.service.RecalculationService;
import com.thrddqno.motomate.util.MaintenanceRules.Reading;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.DynamicTest.dynamicTest;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** web/src/local/rules.test.ts runs the same cases. */
class MaintenanceRulesTest {
    private final JsonNode cases = new ObjectMapper().readTree(getClass().getResourceAsStream("/rules-cases.json"));

    @TestFactory
    Stream<DynamicTest> due() {
        return each(cases.get("due")).map(c -> dynamicTest(c.get("name").asString(), () -> assertEquals(
                c.get("status").asString(),
                MaintenanceRules.dueStatus(integer(c, "kmLeft"), integer(c, "intervalKm"),
                        c.has("daysLeft") ? c.get("daysLeft").asLong() : null,
                        c.path("percent").asInt(10), c.path("days").asInt(7)))));
    }

    @TestFactory
    Stream<DynamicTest> odometer() {
        return each(cases.get("odometer")).map(c -> dynamicTest(c.get("name").asString(), () -> assertEquals(
                integer(c, "current"),
                MaintenanceRules.currentOdometer(each(c.get("readings")).map(r -> new Reading(
                        LocalDate.parse(r.get(0).asString()), Instant.ofEpochSecond(r.get(1).asLong()),
                        r.get(2).asInt(), r.get(3).asBoolean())).toList()).orElse(null))));
    }

    @TestFactory
    Stream<DynamicTest> lastDone() {
        return each(cases.get("lastDone")).map(c -> dynamicTest(c.get("name").asString(), () -> {
            var logs = mock(ServiceLogRepository.class);
            var schedule = MaintenanceSchedule.builder().intervalType(IntervalType.BOTH).intervalMileage(1000).intervalDays(10)
                    .startDate(date(c.get("start"))).startMileage(km(c.get("start"))).build();
            when(logs.findByScheduleId(schedule.getId())).thenReturn(each(c.get("logs")).map(l -> ServiceLog.builder()
                    .dateOfService(date(l)).createdAt(Instant.ofEpochSecond(l.get(1).asLong())).mileageAtService(l.get(2).asInt())
                    .build()).toList());

            new RecalculationService(null, logs, null, null, null, null).lastDone(schedule);

            Integer km = km(c.get("last"));
            LocalDate date = date(c.get("last"));
            assertEquals(km, schedule.getLastServiceMileage());
            assertEquals(date, schedule.getLastServiceDate());
            assertEquals(km == null ? null : km + 1000, schedule.getNextDueMileage());
            assertEquals(date == null ? null : date.plusDays(10), schedule.getNextDueDate());
        }));
    }

    private static LocalDate date(JsonNode pair) {
        return pair.isNull() ? null : LocalDate.parse(pair.get(0).asString());
    }

    private static Integer km(JsonNode pair) {
        return pair.isNull() ? null : pair.get(1).asInt();
    }

    private static Integer integer(JsonNode c, String field) {
        return c.hasNonNull(field) ? c.get(field).asInt() : null;
    }

    private static Stream<JsonNode> each(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false);
    }
}
