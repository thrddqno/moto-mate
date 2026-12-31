package com.thrddqno.motomate.exception;

import lombok.Getter;

/** The entry was changed or deleted elsewhere, so the person must choose which version to keep. */
@Getter
public class ConflictException extends RuntimeException {
    /** The entry as it is now, or null if it is deleted. */
    private final transient Object current;

    public ConflictException(String message, Object current) {
        super(message);
        this.current = current;
    }
}
