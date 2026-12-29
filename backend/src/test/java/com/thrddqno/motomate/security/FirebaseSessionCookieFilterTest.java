package com.thrddqno.motomate.security;

import com.thrddqno.motomate.config.AuthSessionProperties;
import com.thrddqno.motomate.exception.FirebaseAuthenticationException;
import com.thrddqno.motomate.service.AuthSessionService;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FirebaseSessionCookieFilterTest {

    @Mock
    private AuthSessionService authSessionService;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void doFilterInternal_setsAuthenticationWhenSessionCookieIsValid() throws ServletException, IOException {
        AuthSessionProperties properties = new AuthSessionProperties();
        FirebaseSessionCookieFilter filter = new FirebaseSessionCookieFilter(authSessionService, properties);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new jakarta.servlet.http.Cookie("MOTO_MATE_SESSION", "session-cookie"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(authSessionService.verifySessionCookie("session-cookie"))
                .thenReturn(new FirebasePrincipal("firebase-uid", "rider@example.com", "Rider"));

        filter.doFilter(request, response, new MockFilterChain());

        FirebasePrincipal principal = (FirebasePrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        assertEquals("firebase-uid", principal.uid());
    }

    @Test
    void doFilterInternal_clearsAuthenticationWhenSessionCookieIsInvalid() throws ServletException, IOException {
        AuthSessionProperties properties = new AuthSessionProperties();
        FirebaseSessionCookieFilter filter = new FirebaseSessionCookieFilter(authSessionService, properties);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new jakarta.servlet.http.Cookie("MOTO_MATE_SESSION", "bad-cookie"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(authSessionService.verifySessionCookie("bad-cookie"))
                .thenThrow(new FirebaseAuthenticationException("Invalid or expired session"));

        filter.doFilter(request, response, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }
}
