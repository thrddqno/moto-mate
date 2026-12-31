package com.thrddqno.motomate;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
    void everyBikeDetailCanBeEditedFromTheBikePage() throws Exception {
        for (String field : List.of("name", "make", "model", "licensePlate", "vin", "notes", "year")) {
            // As the site does: send back what the bike page loaded, with one change.
            Map<String, Object> page = JsonPath.read(get("/motorcycles/" + bike + "/detail"), "$.data");
            Map<String, Object> form = new HashMap<>();
            for (String name : List.of("name", "make", "model", "licensePlate", "vin", "notes", "year")) {
                form.put(name, page.get(name));
            }
            Object value = field.equals("year") ? (Object) 2020 : "New " + field;
            form.put(field, value);
            mvc.perform(put("/api/v1/motorcycles/" + bike).with(csrf().asHeader())
                    .contentType(MediaType.APPLICATION_JSON).content(new ObjectMapper().writeValueAsString(form)))
                    .andExpect(status().isOk());
            assertEquals(value, JsonPath.read(get("/motorcycles/" + bike + "/detail"), "$.data." + field));
        }
    }

    @Test
    void pagingReturnsEveryRecordWhenTimestampsMatch() throws Exception {
        String at = "2020-01-01T00:00:00.123456Z";
        for (int i = 0; i < 7; i++) {
            jdbc.update("INSERT INTO moto_mate.service_logs (id, schedule_id, motorcycle_id, template_id, mileage_at_service, date_of_service, created_at) "
                    + "VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 1000, '2020-01-01', ?::timestamptz)",
                    UUID.randomUUID().toString(), oilSchedule, bike, OIL, at);
            jdbc.update("INSERT INTO moto_mate.motorcycles (id, user_id, name, current_mileage, initial_mileage, is_active, created_at, updated_at) "
                    + "VALUES (?::uuid, ?::uuid, 'Same time', 0, 0, false, ?::timestamptz, ?::timestamptz)",
                    UUID.randomUUID().toString(), OWNER, at, at);
        }
        assertPagedInFull("/motorcycles?", "SELECT count(*) FROM moto_mate.motorcycles WHERE deleted_at IS NULL");
        assertPagedInFull("/motorcycles/" + bike + "/schedules?",
                "SELECT count(*) FROM moto_mate.maintenance_schedules WHERE deleted_at IS NULL AND motorcycle_id = '" + bike + "'");
        assertPagedInFull("/templates?", "SELECT count(*) FROM moto_mate.maintenance_templates");
        assertPagedInFull("/templates?category=ENGINE&", "SELECT count(*) FROM moto_mate.maintenance_templates WHERE category = 'ENGINE'");
        for (String path : List.of("/motorcycles/" + bike + "/logs?", "/service-logs?motorcycleId=" + bike + "&")) {
            assertPagedInFull(path, "SELECT 7");
            assertPagedInFull(path + "templateName=oil&", "SELECT 7");
        }
        for (String path : List.of("/service-logs?", "/service-logs?templateName=oil&")) {
            assertPagedInFull(path, "SELECT count(*) FROM moto_mate.service_logs l JOIN moto_mate.motorcycles m ON m.id = l.motorcycle_id "
                    + "WHERE l.deleted_at IS NULL AND m.deleted_at IS NULL");
        }
    }

    private void assertPagedInFull(String path, String countSql) throws Exception {
        List<String> ids = new ArrayList<>();
        String cursor = "";
        do {
            String json = get(path + "size=3" + cursor);
            ids.addAll(JsonPath.<List<String>>read(json, "$.data.content[*].id"));
            cursor = JsonPath.<Boolean>read(json, "$.data.hasMore") ? "&cursor=" + JsonPath.read(json, "$.data.nextCursor") : null;
        } while (cursor != null);
        assertEquals(jdbc.queryForObject(countSql, Long.class), ids.size(), path);
        assertEquals(ids.size(), Set.copyOf(ids).size(), path + " repeated a record");
    }

    private String get(String path) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/api/v1" + path)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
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
                op("UPDATE_BIKE", bike, 60, "{\"name\":\"Newer\"}"),
                op("UPDATE_BIKE", bike, 30, "{\"name\":\"Older\"}"));

        assertEquals("APPLIED", result(json, 0));
        assertEquals("SUPERSEDED", result(json, 1));
        assertEquals(List.of("Newer"), bikeField(json, "name"));
    }

    @Test
    void readingsFromTwoDevicesAreBothKeptAndDoNotCompeteWithDetails() throws Exception {
        String json = sync(
                op("UPDATE_BIKE", bike, 90, "{\"name\":\"Renamed on the PC\"}"),
                op("UPDATE_MILEAGE", bike, 60, "{\"mileage\":5200}"),
                op("UPDATE_MILEAGE", bike, 30, "{\"mileage\":5000}"),
                op("SAVE_READING", UUID.randomUUID().toString(), 95, "{\"mileage\":4000,\"dateRead\":\"2026-01-05\"}"));

        for (int i = 0; i < 4; i++) assertEquals("APPLIED", result(json, i));
        assertEquals(List.of("Renamed on the PC"), bikeField(json, "name"));
        assertEquals(List.of(5200), bikeField(json, "currentMileage"));
        assertEquals(4, ((List<?>) JsonPath.read(json, "$.data.readings[?(@.motorcycleId=='" + bike + "')]")).size());
    }

    @Test
    void pastServiceMovesNeitherTheOdometerNorTheNextDue() throws Exception {
        String json = sync(log(UUID.randomUUID().toString(), 1, 1500), log(UUID.randomUUID().toString(), 2, 600)
                .replace("\"dateOfService\":\"2026-01-11\"", "\"dateOfService\":\"2025-06-01\""));

        assertEquals(List.of(1500), bikeField(json, "currentMileage"));
        assertEquals(List.of(3200), schedule(json, "nextDueMileage"));
    }

    @Test
    void serviceForARemovedTaskIsKeptAndTheTaskStaysRemoved() throws Exception {
        String log = UUID.randomUUID().toString();
        String json = sync(op("DELETE_SCHEDULE", oilSchedule, 1, "{}"), log(log, 2, 1500));

        assertEquals("APPLIED", result(json, 1));
        assertEquals(List.of(), schedule(json, "id"));
        assertEquals(1, ((List<?>) JsonPath.read(json, "$.data.serviceLogs[?(@.id=='" + log + "')]")).size());
        assertTrue(JsonPath.<List<String>>read(json, "$.data.deletedIds").contains(oilSchedule));
    }

    /** Every row of the conflict table, with the phone and the site each in both roles. */
    @Test
    void deletingAnEntryChangedElsewhereAsksFirst() throws Exception {
        for (String kind : List.of("LOG", "READING", "FUEL", "VISIT")) {
            String id = UUID.randomUUID().toString();
            String opened = updatedAt(sync(entry("SAVE_" + kind, id, 1500, "")), kind, id);
            // The other device edits it after this one opened it.
            sync(entry("SAVE_" + kind, id, 1600, ",\"base\":\"" + opened + "\""));

            String json = sync(entry("DELETE_" + kind, id, 0, ",\"base\":\"" + opened + "\""));
            assertEquals("CONFLICT", result(json, 0));
            assertEquals(id, JsonPath.read(json, "$.data.results[0].current.id"));
            assertEquals(1, rowsWithId(json, kind, id));
            site("DELETE", kind, id, opened, false, "").andExpect(status().isConflict());

            String changed = updatedAt(json, kind, id);
            if (kind.equals("LOG")) {
                json = sync(entry("DELETE_" + kind, id, 0, ",\"force\":true,\"base\":\"" + opened + "\""));
                assertEquals("APPLIED", result(json, 0));
            } else {
                site("DELETE", kind, id, changed, false, "").andExpect(status().isOk());
            }
            json = sync();
            assertEquals(0, rowsWithId(json, kind, id));
            assertTrue(JsonPath.<List<String>>read(json, "$.data.deletedIds").contains(id));
        }
    }

    @Test
    void aDeletedEntryComesBackOnlyWhenAskedFor() throws Exception {
        for (String kind : List.of("LOG", "READING", "FUEL", "VISIT")) {
            String id = UUID.randomUUID().toString();
            String create = entry("SAVE_" + kind, id, 1500, "");
            String base = updatedAt(sync(create), kind, id);
            assertEquals("APPLIED", result(sync(entry("DELETE_" + kind, id, 0, ",\"base\":\"" + base + "\"")), 0));

            // A repeated create, an old copy and an edit made elsewhere.
            String json = sync(create, entry("SAVE_" + kind, id, 1500, ""), entry("SAVE_" + kind, id, 1700, ",\"base\":\"" + base + "\""));
            assertEquals(List.of("APPLIED", "CONFLICT", "CONFLICT"), JsonPath.read(json, "$.data.results[*].status"));
            assertEquals(0, rowsWithId(json, kind, id));
            site("PUT", kind, id, base, false, body(kind, 1700)).andExpect(status().isConflict());

            if (kind.equals("LOG")) {
                sync(entry("SAVE_" + kind, id, 1700, ",\"force\":true"));
            } else {
                site("PUT", kind, id, base, true, body(kind, 1700)).andExpect(status().isOk());
            }
            json = sync();
            assertEquals(1, rowsWithId(json, kind, id));
            assertEquals(List.of(1700), bikeField(json, "currentMileage"));
        }
    }

    @Test
    void anEntryForARemovedBikeIsAConflictAndCanBringTheBikeBack() throws Exception {
        String id = UUID.randomUUID().toString();
        String json = sync(op("DELETE_BIKE", bike, 1, "{}"), log(id, 2, 1500));
        assertEquals("CONFLICT", result(json, 1));
        json = sync(entry("SAVE_LOG", id, 1500, ",\"force\":true"));
        assertEquals("APPLIED", result(json, 0));
        assertEquals(List.of(1500), bikeField(json, "currentMileage"));
        assertEquals(List.of(3200), schedule(json, "nextDueMileage"));
    }

    @Test
    void removedBikesKeepTheirHistoryForAppsThatAskForIt() throws Exception {
        String id = UUID.randomUUID().toString();
        String old = sync(log(id, 10, 1300), op("DELETE_BIKE", bike, 20, "{}"));
        assertEquals(0, rowsWithId(old, "motorcycles", bike));
        assertEquals(0, rowsWithId(old, "serviceLogs", id));
        assertEquals((Object) null, JsonPath.read(old, "$.data.removed"));

        String asked = send("{\"ops\":[],\"history\":true}").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(0, rowsWithId(asked, "motorcycles", bike));
        assertRemovedBikeIn(asked, "$.data.removed.", id);
        assertRemovedBikeIn(get("/history"), "$.data.", id);
    }

    @Test
    void fuelRaisesTheOdometerOnceHoweverOftenItIsSent() throws Exception {
        String id = UUID.randomUUID().toString();
        String fill = entry("SAVE_FUEL", id, 1500, "");
        sync(fill);
        String json = sync(fill);
        assertEquals(1, rowsWithId(json, "FUEL", id));
        assertEquals(List.of(1500), bikeField(json, "currentMileage"));
        // Earlier the same day, entered later.
        json = sync(entry("SAVE_FUEL", UUID.randomUUID().toString(), 1450, ""));
        assertEquals(List.of(1500), bikeField(json, "currentMileage"));
        json = sync(entry("DELETE_FUEL", id, 0, ",\"base\":\"" + updatedAt(json, "FUEL", id) + "\""));
        assertEquals(List.of(1450), bikeField(json, "currentMileage"));
        assertEquals("REJECTED", result(sync(entry("SAVE_FUEL", id, 1, ",\"force\":true").replace("3.456", "0")), 0));
    }

    /** Undo right after saving sends back the time the save answered with. */
    @Test
    void whatWasJustSavedCanBeDeletedAtOnce() throws Exception {
        for (int i = 0; i < 20; i++) {
            String id = UUID.randomUUID().toString();
            String saved = mvc.perform(put("/api/v1/motorcycles/" + bike + "/fuel/" + id).with(csrf().asHeader())
                            .contentType(MediaType.APPLICATION_JSON).content(body("FUEL", 1500)))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            site("DELETE", "FUEL", id, JsonPath.read(saved, "$.data.updatedAt"), false, "").andExpect(status().isOk());
        }
    }

    @Test
    void aVisitSavesItsServicesTogetherAndOtherWorkAffectsNoTask() throws Exception {
        String before = sync(), id = UUID.randomUUID().toString();
        String a = UUID.randomUUID().toString(), b = UUID.randomUUID().toString();
        List<String> tasks = JsonPath.read(before, "$.data.schedules[?(@.motorcycleId=='" + bike + "')].id");
        String other = tasks.stream().filter(t -> !t.equals(oilSchedule)).findFirst().orElseThrow();
        String save = save("SAVE_VISIT", id, visit(2000, "\"services\":[" + service(a, oilSchedule, "500") + "," + service(b, other, "null")
                + "],\"total\":700"), "");
        sync(save);
        String json = sync(save);
        assertEquals(1, rowsWithId(json, "VISIT", id));
        assertEquals(id, logField(json, a, "visitId"));
        assertEquals(id, logField(json, b, "visitId"));
        assertEquals(700.0, ((Number) visit(json, id, "total")).doubleValue());
        assertEquals(List.of(3700), schedule(json, "nextDueMileage"));
        assertEquals(List.of(2000), bikeField(json, "currentMileage"));

        // A total that is just the sum is not kept apart, and a service left out is removed.
        json = sync(save("SAVE_VISIT", id, visit(2000, "\"services\":[" + service(b, other, "300") + "],\"total\":300"),
                ",\"base\":\"" + visit(json, id, "updatedAt") + "\""));
        assertEquals(null, visit(json, id, "total"));
        assertEquals(0, rowsWithId(json, "LOG", a));
        assertEquals(schedule(before, "nextDueMileage"), schedule(json, "nextDueMileage"));

        String only = UUID.randomUUID().toString();
        String after = sync(save("SAVE_VISIT", only, visit(2100, "\"otherItems\":[{\"name\":\"Puncture\",\"cost\":150}]"), ""));
        assertEquals(List.of(2100), bikeField(after, "currentMileage"));
        assertEquals(schedule(json, "nextDueMileage"), schedule(after, "nextDueMileage"));
        assertEquals("REJECTED", result(sync(save("SAVE_VISIT", UUID.randomUUID().toString(), visit(1, "\"notes\":\"\""), "")), 0));
    }

    /** Changes from a phone that does not know visits. */
    @Test
    void servicesSavedByThemselvesKeepTheirVisitsInOrder() throws Exception {
        String id = UUID.randomUUID().toString(), a = UUID.randomUUID().toString(), b = UUID.randomUUID().toString();
        String json = sync(save("SAVE_VISIT", id, visit(2000, "\"services\":[" + service(a, oilSchedule, "500") + ","
                + service(b, oilSchedule, "200") + "],\"total\":800"), ""));

        // A new cost, with the same date and odometer: stays, and 100 is still not itemised.
        json = sync(save("SAVE_LOG", a, body("LOG", 2000).replace("}", ",\"cost\":600}"), base(json, a)));
        assertEquals(id, logField(json, a, "visitId"));
        assertEquals(900.0, ((Number) visit(json, id, "total")).doubleValue());

        // Another odometer: moves to a visit of its own.
        json = sync(save("SAVE_LOG", a, body("LOG", 1900).replace("}", ",\"cost\":600}"), base(json, a)));
        String own = logField(json, a, "visitId");
        assertTrue(!own.equals(id));
        assertEquals(300.0, ((Number) visit(json, id, "total")).doubleValue());
        assertEquals(1900, visit(json, own, "mileage"));

        // Alone in its visit now: the visit follows, and goes with it.
        json = sync(save("SAVE_LOG", a, body("LOG", 1950), base(json, a)));
        assertEquals(own, logField(json, a, "visitId"));
        assertEquals(1950, visit(json, own, "mileage"));
        String base = base(json, a);
        json = sync(entry("DELETE_LOG", a, 0, base));
        assertEquals(0, rowsWithId(json, "VISIT", own));
        assertTrue(JsonPath.<List<String>>read(json, "$.data.deletedIds").contains(own));
        assertEquals(1, rowsWithId(json, "VISIT", id));

        // Restored on request, also into a visit again.
        json = sync(save("SAVE_LOG", a, body("LOG", 1950), base + ",\"force\":true"));
        assertEquals(1, rowsWithId(json, "VISIT", logField(json, a, "visitId")));
        json = sync(entry("CREATE_LOG", UUID.randomUUID().toString(), 0, "").replace("\"body\":{}", "\"body\":" + body("LOG", 1960)));
        assertEquals("APPLIED", result(json, 0));
    }

    private String base(String json, String log) {
        return ",\"base\":\"" + updatedAt(json, "LOG", log) + "\"";
    }

    private void assertRemovedBikeIn(String json, String at, String log) {
        assertEquals(1, JsonPath.<List<?>>read(json, at + "removedBikes[?(@.id=='" + bike + "')]").size());
        assertEquals(1, JsonPath.<List<?>>read(json, at + "serviceLogs[?(@.id=='" + log + "')]").size());
        assertEquals(1, JsonPath.<List<?>>read(json, at + "readings[?(@.id=='" + bike + "')]").size());
    }

    @Test
    void correctingOrDeletingAWrongEntryPutsEveryDuePointBack() throws Exception {
        String before = sync();
        String wrong = UUID.randomUUID().toString(), log = UUID.randomUUID().toString();
        String json = sync(entry("SAVE_READING", wrong, 142500, ""), entry("SAVE_LOG", log, 142500, ""));
        assertEquals(List.of(142500), bikeField(json, "currentMileage"));
        assertEquals(List.of(144200), schedule(json, "nextDueMileage"));

        json = sync(entry("SAVE_READING", wrong, 1425, ",\"base\":\"" + updatedAt(json, "READING", wrong) + "\""),
                entry("DELETE_LOG", log, 0, ",\"base\":\"" + updatedAt(json, "LOG", log) + "\""));
        assertEquals(List.of(1425), bikeField(json, "currentMileage"));
        assertEquals(schedule(before, "nextDueMileage"), schedule(json, "nextDueMileage"));
        assertEquals(schedule(before, "lastServiceDate"), schedule(json, "lastServiceDate"));

        // The reading the bike was added with, which its tasks count from. It has the bike's ID.
        json = sync(entry("SAVE_READING", bike, 500, ",\"base\":\"" + updatedAt(json, "READING", bike) + "\""));
        assertEquals(List.of(2200), schedule(json, "nextDueMileage"));
    }

    private String body(String kind, int km) {
        String today = java.time.LocalDate.now().toString();
        return switch (kind) {
            case "LOG" -> "{\"scheduleId\":\"" + oilSchedule + "\",\"dateOfService\":\"" + today + "\",\"mileageAtService\":" + km + "}";
            case "FUEL" -> "{\"mileage\":" + km + ",\"dateFilled\":\"" + today + "\",\"litres\":3.456,\"paid\":210.5,"
                    + "\"fullTank\":true,\"missedBefore\":false}";
            case "VISIT" -> visit(km, "\"total\":900,\"services\":[{\"id\":\"" + UUID.randomUUID() + "\",\"scheduleId\":\"" + oilSchedule
                    + "\",\"cost\":700}],\"otherItems\":[{\"name\":\"Puncture\",\"cost\":150}]");
            default -> "{\"mileage\":" + km + ",\"dateRead\":\"" + today + "\"}";
        };
    }

    private static String visit(int km, String more) {
        return "{\"mileage\":" + km + ",\"dateOfService\":\"" + java.time.LocalDate.now() + "\"," + more + "}";
    }

    private static String service(String id, String schedule, String cost) {
        return "{\"id\":\"" + id + "\",\"scheduleId\":\"" + schedule + "\",\"cost\":" + cost + "}";
    }

    private String save(String type, String id, String body, String extra) {
        return entry(type, id, 1, extra).replaceFirst("\"body\":.*", java.util.regex.Matcher.quoteReplacement("\"body\":" + body + "}"));
    }

    private Object visit(String json, String id, String field) {
        return JsonPath.<List<Object>>read(json, path("VISIT", id) + "." + field).getFirst();
    }

    private String logField(String json, String id, String field) {
        return String.valueOf(JsonPath.<List<Object>>read(json, path("LOG", id) + "." + field).getFirst());
    }

    private String entry(String type, String id, int km, String extra) {
        return op(type, id, 0, type.startsWith("SAVE") ? body(type.substring(5), km) : "{}")
                .replaceFirst("\"occurredAt\":\"[^\"]+\"", "\"occurredAt\":\"" + Instant.now() + "\"" + extra);
    }

    private org.springframework.test.web.servlet.ResultActions site(
            String method, String kind, String id, String base, boolean force, String body) throws Exception {
        var request = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request(
                        org.springframework.http.HttpMethod.valueOf(method),
                        "/api/v1/motorcycles/" + bike + Map.of("LOG", "/logs/", "READING", "/readings/", "FUEL", "/fuel/", "VISIT", "/visits/").get(kind) + id)
                .param("base", base).param("force", "" + force).contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(request.with(csrf().asHeader()));
    }

    private String updatedAt(String json, String kind, String id) {
        return JsonPath.<List<String>>read(json, path(kind, id) + ".updatedAt").getFirst();
    }

    private int rowsWithId(String json, String kind, String id) {
        return JsonPath.<List<Object>>read(json, path(kind, id)).size();
    }

    private static String path(String kind, String id) {
        return "$.data." + Map.of("LOG", "serviceLogs", "READING", "readings", "FUEL", "fuel", "VISIT", "visits").getOrDefault(kind, kind) + "[?(@.id=='" + id + "')]";
    }

    @Test
    void unknownChangesAndFutureDatesAreRefusedAlone() throws Exception {
        String json = sync(op("FROM_A_NEWER_APP", bike, 1, "{}"),
                op("SAVE_READING", UUID.randomUUID().toString(), 1, "{\"mileage\":1,\"dateRead\":\"2999-01-01\"}"),
                log(UUID.randomUUID().toString(), 1, 1500).replace("2026-01-11", "2999-01-01"),
                op("UPDATE_BIKE", bike, 1, "{\"name\":\"Kept\"}"));

        for (int i = 0; i < 3; i++) assertEquals("REJECTED", result(json, i));
        assertEquals(List.of("Kept"), bikeField(json, "name"));
    }

    @Test
    void refusesAPhoneFromAnotherServerOrANewerCopyBeforeApplyingAnything() throws Exception {
        String before = sync();
        String server = JsonPath.read(before, "$.data.serverId"), checkpoint = JsonPath.read(before, "$.data.checkpoint");
        String rename = op("UPDATE_BIKE", bike, 1, "{\"name\":\"Must not apply\"}");

        for (String ids : List.of(ids(UUID.randomUUID().toString(), checkpoint), ids(server, UUID.randomUUID().toString()))) {
            send("{\"ops\":[" + rename + "]," + ids + "}").andExpect(status().isConflict());
        }
        // Older checkpoints stay valid: the newest answer may never have reached the phone.
        sync();
        String after = send("{\"ops\":[]," + ids(server, checkpoint) + "}").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(List.of("Click"), bikeField(after, "name"));
        assertEquals(server, JsonPath.read(after, "$.data.serverId"));
    }

    @Test
    void restoreAddsWhatIsMissingOnceAndNeverRevivesDeletedRecords() throws Exception {
        String log = UUID.randomUUID().toString(), kept = UUID.randomUUID().toString();
        String phone = sync(log(log, 1, 1500), log(kept, 2, 1600), entry("SAVE_FUEL", UUID.randomUUID().toString(), 1700, ""),
                entry("SAVE_VISIT", UUID.randomUUID().toString(), 1800, ""));
        String records = "{\"motorcycles\":" + rows(phone, "motorcycles") + ",\"schedules\":" + rows(phone, "schedules")
                + ",\"serviceLogs\":" + rows(phone, "serviceLogs") + ",\"readings\":" + rows(phone, "readings")
                + ",\"fuel\":" + rows(phone, "fuel")
                + ",\"visits\":" + rows(phone, "visits") + "}";
        // As an older copy would be: no bike, tasks, services or readings.
        jdbc.update("DELETE FROM moto_mate.visit_other_items WHERE visit_id IN (SELECT id FROM moto_mate.service_visits "
                + "WHERE motorcycle_id = ?::uuid)", bike);
        for (String table : List.of("service_logs", "service_visits", "odometer_readings", "fuel_fills", "maintenance_schedules")) {
            jdbc.update("DELETE FROM moto_mate." + table + " WHERE motorcycle_id = ?::uuid", bike);
        }
        jdbc.update("DELETE FROM moto_mate.motorcycles WHERE id = ?::uuid", bike);
        assertEquals(List.of(), bikeField(sync(), "id"));

        for (int i = 0; i < 2; i++) {
            String json = send("{\"ops\":[],\"restore\":" + records + "}").andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            for (String kind : List.of("motorcycles", "schedules", "serviceLogs", "readings", "fuel", "visits")) {
                assertEquals(rows(phone, kind), rows(json, kind), kind);
            }
        }
        sync(op("DELETE_BIKE", bike, 60 * 24 * 30, "{}"));
        send("{\"ops\":[],\"restore\":" + records + "}").andExpect(status().isOk());
        assertEquals(List.of(), bikeField(sync(), "id"));
    }

    private static String ids(String server, String checkpoint) {
        return "\"serverId\":\"" + server + "\",\"checkpoint\":\"" + checkpoint + "\"";
    }

    private String rows(String json, String kind) throws Exception {
        List<Map<String, Object>> rows = JsonPath.read(json, "$.data." + kind + "[?(@." + (kind.equals("motorcycles") ? "id" : "motorcycleId")
                + "=='" + bike + "')]");
        return new ObjectMapper().writeValueAsString(rows.stream().sorted(java.util.Comparator.comparing(r -> (String) r.get("id"))).toList());
    }

    private List<Object> bikeField(String json, String field) {
        return JsonPath.read(json, "$.data.motorcycles[?(@.id=='" + bike + "')]." + field);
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

    private org.springframework.test.web.servlet.ResultActions send(String body) throws Exception {
        return mvc.perform(post("/api/v1/sync").header("Authorization", "Bearer " + TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private String sync(String... ops) throws Exception {
        return send("{\"ops\":[" + String.join(",", ops) + "]}")
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private String result(String json, int index) {
        return JsonPath.read(json, "$.data.results[" + index + "].status");
    }

    private List<Object> schedule(String json, String field) {
        return JsonPath.read(json, "$.data.schedules[?(@.id=='" + oilSchedule + "')]." + field);
    }
}
