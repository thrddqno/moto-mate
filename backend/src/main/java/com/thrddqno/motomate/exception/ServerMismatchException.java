package com.thrddqno.motomate.exception;

/** The phone last synced with another database, or with a newer copy of this one. */
public class ServerMismatchException extends RuntimeException {
    public ServerMismatchException() {
        super("This server does not match the phone");
    }
}
