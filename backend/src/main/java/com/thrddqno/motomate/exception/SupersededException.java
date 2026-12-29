package com.thrddqno.motomate.exception;

/** The stored record was changed after the incoming edit was made, so the edit must not overwrite it. */
public class SupersededException extends RuntimeException {
    public SupersededException() {
        super("A newer change already exists");
    }
}
