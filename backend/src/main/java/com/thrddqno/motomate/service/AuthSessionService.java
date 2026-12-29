package com.thrddqno.motomate.service;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import com.google.firebase.auth.SessionCookieOptions;
import com.thrddqno.motomate.config.AuthSessionProperties;
import com.thrddqno.motomate.dto.response.SessionUserResponse;
import com.thrddqno.motomate.exception.FirebaseAuthenticationException;
import com.thrddqno.motomate.security.FirebasePrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class AuthSessionService {

    private static final Duration RECENT_SIGN_IN_WINDOW = Duration.ofMinutes(5);

    private final FirebaseAuth firebaseAuth;
    private final AuthSessionProperties authSessionProperties;

    public String createSessionCookie(String idToken) {
        try {
            FirebaseToken decodedToken = firebaseAuth.verifyIdToken(idToken, true);
            ensureRecentAuthentication(decodedToken);

            return firebaseAuth.createSessionCookie(idToken, SessionCookieOptions.builder()
                    .setExpiresIn(authSessionProperties.getLifetimeSeconds() * 1000)
                    .build());
        } catch (FirebaseAuthException e) {
            throw new FirebaseAuthenticationException("Invalid Firebase authentication token", e);
        }
    }

    public FirebasePrincipal verifySessionCookie(String sessionCookie) {
        try {
            FirebaseToken decodedToken = firebaseAuth.verifySessionCookie(sessionCookie, true);
            return toPrincipal(decodedToken);
        } catch (FirebaseAuthException e) {
            throw new FirebaseAuthenticationException("Invalid or expired session", e);
        }
    }

    public SessionUserResponse toSessionUserResponse(FirebasePrincipal principal) {
        return SessionUserResponse.builder()
                .uid(principal.uid())
                .email(principal.email())
                .displayName(principal.displayName())
                .build();
    }

    public SessionUserResponse createSessionUserResponseFromIdToken(String idToken) {
        try {
            FirebaseToken decodedToken = firebaseAuth.verifyIdToken(idToken, true);
            return toSessionUserResponse(toPrincipal(decodedToken));
        } catch (FirebaseAuthException e) {
            throw new FirebaseAuthenticationException("Invalid Firebase authentication token", e);
        }
    }

    private void ensureRecentAuthentication(FirebaseToken decodedToken) {
        Object authTimeClaim = decodedToken.getClaims().get("auth_time");
        if (!(authTimeClaim instanceof Number authTimeSeconds)) {
            throw new FirebaseAuthenticationException("Recent authentication is required");
        }

        Instant authTime = Instant.ofEpochSecond(authTimeSeconds.longValue());
        if (authTime.isBefore(Instant.now().minus(RECENT_SIGN_IN_WINDOW))) {
            throw new FirebaseAuthenticationException("Recent authentication is required");
        }
    }

    private FirebasePrincipal toPrincipal(FirebaseToken decodedToken) {
        return new FirebasePrincipal(
                decodedToken.getUid(),
                decodedToken.getEmail(),
                decodedToken.getName());
    }
}
