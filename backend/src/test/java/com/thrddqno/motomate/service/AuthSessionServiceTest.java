package com.thrddqno.motomate.service;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import com.thrddqno.motomate.config.AuthSessionProperties;
import com.thrddqno.motomate.exception.FirebaseAuthenticationException;
import com.thrddqno.motomate.security.FirebasePrincipal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthSessionServiceTest {

    @Mock
    private FirebaseAuth firebaseAuth;

    @Mock
    private FirebaseToken firebaseToken;

    private AuthSessionService authSessionService;

    @BeforeEach
    void setUp() {
        AuthSessionProperties properties = new AuthSessionProperties();
        properties.setLifetimeSeconds(604800);
        authSessionService = new AuthSessionService(firebaseAuth, properties);
    }

    @Test
    void createSessionCookie_createsSevenDayCookieForRecentSignIn() throws Exception {
        when(firebaseAuth.verifyIdToken("id-token", true)).thenReturn(firebaseToken);
        when(firebaseToken.getClaims()).thenReturn(Map.of("auth_time", Instant.now().getEpochSecond()));
        when(firebaseAuth.createSessionCookie(eq("id-token"), any())).thenReturn("session-cookie");

        String sessionCookie = authSessionService.createSessionCookie("id-token");

        assertEquals("session-cookie", sessionCookie);
        verify(firebaseAuth).createSessionCookie(eq("id-token"), any());
    }

    @Test
    void createSessionCookie_rejectsOldAuthentication() throws Exception {
        when(firebaseAuth.verifyIdToken("id-token", true)).thenReturn(firebaseToken);
        when(firebaseToken.getClaims()).thenReturn(Map.of("auth_time", Instant.now().minusSeconds(600).getEpochSecond()));

        assertThrows(FirebaseAuthenticationException.class, () -> authSessionService.createSessionCookie("id-token"));
    }

    @Test
    void verifySessionCookie_returnsPrincipal() throws Exception {
        when(firebaseAuth.verifySessionCookie("session-cookie", true)).thenReturn(firebaseToken);
        when(firebaseToken.getUid()).thenReturn("firebase-uid");
        when(firebaseToken.getEmail()).thenReturn("rider@example.com");
        when(firebaseToken.getName()).thenReturn("Rider");

        FirebasePrincipal principal = authSessionService.verifySessionCookie("session-cookie");

        assertEquals("firebase-uid", principal.uid());
        assertEquals("rider@example.com", principal.email());
        assertEquals("Rider", principal.displayName());
    }

    @Test
    void verifySessionCookie_wrapsFirebaseFailures() throws Exception {
        when(firebaseAuth.verifySessionCookie("session-cookie", true)).thenThrow(mock(FirebaseAuthException.class));

        assertThrows(FirebaseAuthenticationException.class, () -> authSessionService.verifySessionCookie("session-cookie"));
    }
}
