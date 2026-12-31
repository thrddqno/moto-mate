package com.thrddqno.motomate.util;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class CursorCodecTest {
    private static final Instant AT = Instant.parse("2026-01-10T02:00:00.123456Z");

    @Test
    void keepsTimeAndId() {
        UUID id = UUID.randomUUID();
        assertEquals(new CursorCodec.Cursor(AT, id), CursorCodec.decode(CursorCodec.encode(AT, id)));
        assertNull(CursorCodec.decode(null));
        assertNull(CursorCodec.decode(" "));
    }

    @Test
    void acceptsCursorsFromTheVersionBefore() {
        String old = Base64.getUrlEncoder().withoutPadding().encodeToString(AT.toString().getBytes(StandardCharsets.UTF_8));
        assertEquals(new CursorCodec.Cursor(AT, new UUID(0, 0)), CursorCodec.decode(old));
    }
}
