package com.thrddqno.motomate.controller;

import com.thrddqno.motomate.config.AuthSessionProperties;
import com.thrddqno.motomate.dto.ApiResponse;
import com.thrddqno.motomate.dto.request.CreateSessionRequest;
import com.thrddqno.motomate.dto.response.CsrfTokenResponse;
import com.thrddqno.motomate.dto.response.SessionUserResponse;
import com.thrddqno.motomate.security.FirebasePrincipal;
import com.thrddqno.motomate.service.AuthSessionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthSessionService authSessionService;
    private final AuthSessionProperties authSessionProperties;

    @GetMapping("/csrf")
    public ApiResponse<CsrfTokenResponse> getCsrfToken(CsrfToken csrfToken) {
        return ApiResponse.success("CSRF token generated", CsrfTokenResponse.builder()
                .token(csrfToken.getToken())
                .build());
    }

    @PostMapping("/session")
    public org.springframework.http.ResponseEntity<ApiResponse<SessionUserResponse>> createSession(
            @Valid @RequestBody CreateSessionRequest request) {
        String sessionCookie = authSessionService.createSessionCookie(request.getIdToken());
        SessionUserResponse sessionUser = authSessionService.createSessionUserResponseFromIdToken(request.getIdToken());

        return org.springframework.http.ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, buildSessionCookie(sessionCookie).toString())
                .body(ApiResponse.success("Session created successfully", sessionUser));
    }

    @GetMapping("/session")
    public ApiResponse<SessionUserResponse> getSession(Authentication authentication) {
        FirebasePrincipal principal = (FirebasePrincipal) authentication.getPrincipal();
        return ApiResponse.success("Session retrieved successfully", authSessionService.toSessionUserResponse(principal));
    }

    @PostMapping("/logout")
    public org.springframework.http.ResponseEntity<ApiResponse<Void>> logout() {
        return org.springframework.http.ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, clearSessionCookie().toString())
                .body(ApiResponse.success("Session cleared successfully", null));
    }

    private ResponseCookie buildSessionCookie(String value) {
        return ResponseCookie.from(authSessionProperties.getName(), value)
                .httpOnly(true)
                .secure(authSessionProperties.isSecure())
                .sameSite(authSessionProperties.getSameSite())
                .path("/")
                .maxAge(authSessionProperties.getLifetimeSeconds())
                .build();
    }

    private ResponseCookie clearSessionCookie() {
        return ResponseCookie.from(authSessionProperties.getName(), "")
                .httpOnly(true)
                .secure(authSessionProperties.isSecure())
                .sameSite(authSessionProperties.getSameSite())
                .path("/")
                .maxAge(0)
                .build();
    }
}
