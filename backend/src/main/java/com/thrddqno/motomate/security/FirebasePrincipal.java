package com.thrddqno.motomate.security;

import java.security.Principal;

public record FirebasePrincipal(String uid, String email, String displayName) implements Principal {
    @Override
    public String getName() {
        return uid;
    }
}
