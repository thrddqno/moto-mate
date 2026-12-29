package com.thrddqno.motomate;

import com.jayway.jsonpath.JsonPath;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Runs sync over HTTP against a real Postgres. Set SYNC_TEST_DB_URL to an empty, disposable database to enable it. */
@EnabledIfEnvironmentVariable(named = "SYNC_TEST_DB_URL", matches = ".+")
@AutoConfigureMockMvc
@SpringBootTest(properties = {
        "spring.datasource.url=${SYNC_TEST_DB_URL}",
        "spring.datasource.username=motomate_admin",
        "spring.datasource.password=motomate_password",
        "app.single-owner.enabled=true",
        "app.single-owner.user-id=" + SyncIntegrationTest.OWNER,
        "app.sync.token=" + SyncIntegrationTest.TOKEN,
        "security.device-token.encryption-key-base64=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
        "security.device-token.hash-key-base64=YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODk=",
        "spring.jpa.show-sql=false"
})
class SyncIntegrationTest {
    static final String OWNER = "10000000-0000-0000-0000-000000000001";
    static final String TOKEN = "test-sync-token-0123456789";
    static final String OIL = "b1c2d3e4-f5a6-7890-bcde-f12345678001";
    static final Instant T0 = Instant.parse("2026-01-10T02:00:00Z");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    final String bike = UUID.randomUUID().toString();
    final String oilSchedule = UUID.randomUUID().toString();

    /** The app refuses to start without its owner, so the row must exist before Spring starts. */
    @BeforeAll
    static void createOwner() {
        var dataSource = new DriverManagerDataSource(System.getenv("SYNC_TEST_DB_URL"), "motomate_admin", "motomate_password");
        Flyway.configure().dataSource(dataSource).schemas("moto_mate").load().migrate();
        new JdbcTemplate(dataSource).update("INSERT INTO moto_mate.users (id, firebase_uid, updated_at) "
                + "VALUES (?::uuid, 'fixture', '2026-01-01') ON CONFLICT DO NOTHING", OWNER);
    }

    @BeforeEach
    void createBikeOffline() throws Exception {
        String json = sync(createBike(UUID.randomUUID().toString()));
        assertEquals("APPLIED", result(json, 0));
    }

    @Test
    void offlineBikeKeepsItsIdsAndDates() throws Exception {
        String json = sync();
        assertEquals(18, ((List<?>) JsonPath.read(json, "$.data.schedules[?(@.motorcycleId=='" + bike + "')]")).size());
        assertEquals(List.of(2700), schedule(json, "nextDueMileage"));
        assertEquals(List.of("2026-01-10"), schedule(json, "lastServiceDate"));
    }

    @Test
    void resendingEverythingAfterDeletingChangesNothing() throws Exception {
        String[] ops = {
                createBike(UUID.randomUUID().toString()).replace(bike, UUID.randomUUID().toString())
                        .replace(oilSchedule, UUID.randomUUID().toString()),
                op("UPDATE_MILEAGE", bike, 1, "{\"mileage\":1500}"),
                log(UUID.randomUUID().toString(), 2, 1500),
                op("DELETE_BIKE", bike, 3, "{}")};
        String first = sync(ops);
        Integer rows = jdbc.queryForObject("select count(*) from moto_mate.motorcycles", Integer.class);
        String second = sync(ops);

        for (int i = 0; i < ops.length; i++) {
            assertEquals("APPLIED", result(first, i));
            assertEquals("APPLIED", result(second, i));
        }
        assertEquals(rows, jdbc.queryForObject("select count(*) from moto_mate.motorcycles", Integer.class));
        assertEquals(List.of(), JsonPath.read(second, "$.data.motorcycles[?(@.id=='" + bike + "')]"));
    }

    @Test
    void olderEditDoesNotOverwriteNewerOne() throws Exception {
        String json = sync(
                op("UPDATE_MILEAGE", bike, 60, "{\"mileage\":5200}"),
                op("UPDATE_MILEAGE", bike, 30, "{\"mileage\":5000}"));

        assertEquals("APPLIED", result(json, 0));
        assertEquals("SUPERSEDED", result(json, 1));
        assertEquals(List.of(5200), JsonPath.read(json, "$.data.motorcycles[?(@.id=='" + bike + "')].currentMileage"));
    }

    @Test
    void lateArrivingOlderLogIsKeptButDoesNotMoveNextDue() throws Exception {
        String json = sync(log(UUID.randomUUID().toString(), 60, 3000), log(UUID.randomUUID().toString(), 30, 2000));

        assertEquals("APPLIED", result(json, 1));
        assertEquals(2, ((List<?>) JsonPath.read(json, "$.data.serviceLogs[?(@.motorcycleId=='" + bike + "')]")).size());
        assertEquals(List.of(4700), schedule(json, "nextDueMileage"));
    }

    @Test
    void badChangesAreRejectedWithoutAffectingTheOthers() throws Exception {
        String tooLong = "x".repeat(60);
        String json = sync(
                op("UPDATE_BIKE", bike, 1, "{\"name\":\"Renamed\",\"licensePlate\":\"" + tooLong + "\"}"),
                op("UPDATE_BIKE", bike, 1, "{\"name\":\" \"}"),
                op("UPDATE_MILEAGE", bike, 1, "{}"),
                op("UPDATE_MILEAGE", UUID.randomUUID().toString(), 1, "{\"mileage\":1}"),
                op("UPDATE_MILEAGE", bike, 1, "{\"mileage\":\"abc\"}"),
                op("UPDATE_MILEAGE", bike, 2, "{\"mileage\":1234}"));

        for (int i = 0; i < 5; i++) {
            assertEquals("REJECTED", result(json, i), "op " + i);
        }
        assertEquals("APPLIED", result(json, 5));
        assertEquals(List.of("Click"), JsonPath.read(json, "$.data.motorcycles[?(@.id=='" + bike + "')].name"));
        assertEquals(List.of(1234), JsonPath.read(json, "$.data.motorcycles[?(@.id=='" + bike + "')].currentMileage"));
    }

    @Test
    void schedulesAndSettingsSync() throws Exception {
        String added = UUID.randomUUID().toString();
        String json = sync(
                op("CREATE_SCHEDULE", added, 1, "{\"templateId\":\"" + OIL + "\",\"intervalType\":\"DATE\",\"intervalDays\":10}"),
                op("UPDATE_SCHEDULE", added, 2, "{\"isActive\":false,\"intervalDays\":20}"),
                op("DELETE_SCHEDULE", oilSchedule, 3, "{}"),
                "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"UPDATE_NOTIFICATION_SETTINGS\",\"occurredAt\":\""
                        + Instant.now() + "\",\"body\":{\"reminderThresholdDays\":5,\"reminderThresholdPercent\":20}}");

        for (int i = 0; i < 4; i++) {
            assertEquals("APPLIED", result(json, i), "op " + i);
        }
        assertEquals(List.of("2026-01-30"), JsonPath.read(json, "$.data.schedules[?(@.id=='" + added + "')].nextDueDate"));
        assertEquals(List.of(false), JsonPath.read(json, "$.data.schedules[?(@.id=='" + added + "')].isActive"));
        assertEquals(List.of(), schedule(json, "id"));
        assertEquals(5, (Integer) JsonPath.read(json, "$.data.profile.reminderThresholdDays"));
    }

    private String createBike(String opId) {
        return "{\"id\":\"" + opId + "\",\"type\":\"CREATE_BIKE\",\"targetId\":\"" + bike + "\",\"occurredAt\":\"" + T0
                + "\",\"body\":{\"name\":\"Click\",\"currentMileage\":1000},\"scheduleIds\":{\"" + OIL + "\":\"" + oilSchedule + "\"}}";
    }

    private String log(String id, int minutes, int mileage) {
        return op("CREATE_LOG", id, minutes, "{\"scheduleId\":\"" + oilSchedule
                + "\",\"dateOfService\":\"2026-01-11\",\"mileageAtService\":" + mileage + ",\"cost\":450.5}");
    }

    private String op(String type, String target, int minutes, String body) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"targetId\":\"" + target
                + "\",\"bikeId\":\"" + bike + "\",\"occurredAt\":\"" + T0.plusSeconds(minutes * 60L) + "\",\"body\":" + body + "}";
    }

    private String sync(String... ops) throws Exception {
        return mvc.perform(post("/api/v1/sync").header("Authorization", "Bearer " + TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ops\":[" + String.join(",", ops) + "]}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private String result(String json, int index) {
        return JsonPath.read(json, "$.data.results[" + index + "].status");
    }

    private List<Object> schedule(String json, String field) {
        return JsonPath.read(json, "$.data.schedules[?(@.id=='" + oilSchedule + "')]." + field);
    }
}
