package com.thrddqno.motomate.util;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

/** Marks where a page ended. The ID separates records created at the same moment. */
public final class CursorCodec {

    private static final UUID LOWEST_ID = new UUID(0, 0);

    public record Cursor(Instant createdAt, UUID id) {
    }

    private CursorCodec() {
    }

    public static String encode(Instant createdAt, UUID id) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString((createdAt + "|" + id).getBytes(StandardCharsets.UTF_8));
    }

    public static Cursor decode(String cursor) {
        if (cursor == null || cursor.isBlank()) {
            return null;
        }
        String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", 2);
        // A page opened before this version was deployed sends only the time.
        return new Cursor(Instant.parse(parts[0]), parts.length == 2 ? UUID.fromString(parts[1]) : LOWEST_ID);
    }
}
