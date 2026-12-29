package com.thrddqno.motomate.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

/** Authenticates the phone by its shared token. With no token configured, nothing is ever authenticated. */
public final class SyncTokenFilter extends OncePerRequestFilter {
    private static final int MIN_TOKEN_LENGTH = 20;

    private final byte[] expected;

    public SyncTokenFilter(String token) {
        if (!token.isBlank() && token.length() < MIN_TOKEN_LENGTH) {
            throw new IllegalStateException("SYNC_TOKEN must be at least " + MIN_TOKEN_LENGTH + " characters");
        }
        this.expected = token.isBlank() ? null : ("Bearer " + token).getBytes(StandardCharsets.UTF_8);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (expected != null && header != null
                && MessageDigest.isEqual(expected, header.getBytes(StandardCharsets.UTF_8))) {
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken("phone", null, List.of()));
        }
        chain.doFilter(request, response);
    }
}
