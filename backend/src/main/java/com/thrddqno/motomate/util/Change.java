package com.thrddqno.motomate.util;

import com.thrddqno.motomate.exception.ConflictException;
import com.thrddqno.motomate.exception.SupersededException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/**
 * A save or delete of one history entry.
 *
 * @param base  when the version it was made from was last updated; null for a new entry
 * @param force the person has seen the other version and chose this one
 */
public record Change(UUID id, Instant at, Instant base, boolean force) {

    /** The database keeps microseconds, and what is answered must equal what is stored. */
    public Change {
        at = at.truncatedTo(ChronoUnit.MICROS);
    }

    public static Change create(UUID id, Instant at) {
        return new Change(id, at, null, false);
    }

    /** Between two edits the newer wins, but a deleted entry returns only when asked for. */
    public void requireSaveAllowed(Instant updatedAt, Instant deletedAt) {
        if (force) {
            return;
        }
        if (deletedAt != null) {
            throw new ConflictException("This entry was deleted on another device", null);
        }
        if (updatedAt.isAfter(at)) {
            throw new SupersededException();
        }
    }

    /** Later than the base, not different from it: a phone whose clock runs ahead has its own times corrected here. */
    public void requireDeleteAllowed(Instant updatedAt, Object current) {
        if (!force && updatedAt.isAfter(base == null ? at : base)) {
            throw new ConflictException("This entry was changed on another device", current);
        }
    }
}
