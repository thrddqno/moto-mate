package com.thrddqno.motomate.security;

import com.thrddqno.motomate.config.AuthSessionProperties;
import com.thrddqno.motomate.exception.FirebaseAuthenticationException;
import com.thrddqno.motomate.service.AuthSessionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;

@Component
@ConditionalOnProperty(name = "app.single-owner.enabled", havingValue = "false", matchIfMissing = true)
public class FirebaseSessionCookieFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(FirebaseSessionCookieFilter.class);

    private final AuthSessionService authSessionService;
    private final AuthSessionProperties authSessionProperties;

    public FirebaseSessionCookieFilter(AuthSessionService authSessionService, AuthSessionProperties authSessionProperties) {
        this.authSessionService = authSessionService;
        this.authSessionProperties = authSessionProperties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        Cookie sessionCookie = findSessionCookie(request.getCookies());
        if (sessionCookie != null) {
            try {
                FirebasePrincipal principal = authSessionService.verifySessionCookie(sessionCookie.getValue());
                UsernamePasswordAuthenticationToken authentication =
                        new UsernamePasswordAuthenticationToken(principal, null, new ArrayList<>());
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authentication);
                log.debug("Firebase session auth OK: uid={}, path={}", principal.uid(), request.getRequestURI());
            } catch (FirebaseAuthenticationException e) {
                log.debug("Firebase session verification failed for path={}: {}", request.getRequestURI(), e.getMessage());
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }

    private Cookie findSessionCookie(Cookie[] cookies) {
        if (cookies == null) {
            return null;
        }

        for (Cookie cookie : cookies) {
            if (authSessionProperties.getName().equals(cookie.getName())) {
                return cookie;
            }
        }

        return null;
    }
}
