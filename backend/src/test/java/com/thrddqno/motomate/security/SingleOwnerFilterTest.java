package com.thrddqno.motomate.security;

import com.thrddqno.motomate.config.SingleOwnerProperties;
import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SingleOwnerFilterTest {
    private final UserRepository users = mock(UserRepository.class);
    private final UUID id = UUID.fromString("10000000-0000-0000-0000-000000000001");

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private SingleOwnerProperties properties() {
        SingleOwnerProperties p = new SingleOwnerProperties();
        p.setEnabled(true);
        p.setUserId(id);
        return p;
    }

    @Test void usesExistingOwnerWithoutCookieAndIgnoresUntrustedIdentity() throws Exception {
        User owner = User.builder().id(id).firebaseUid("fixture-owner").email("owner@example.test").build();
        when(users.findById(id)).thenReturn(Optional.of(owner));
        SingleOwnerFilter filter = new SingleOwnerFilter(properties(), users);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new jakarta.servlet.http.Cookie("MOTO_MATE_SESSION", "another-user-cookie"));
        request.addHeader("X-User-Id", UUID.randomUUID().toString());
        filter.doFilter(request, new MockHttpServletResponse(), (req, res) -> {
            var authentication = SecurityContextHolder.getContext().getAuthentication();
            assertTrue(authentication.isAuthenticated());
            assertEquals("fixture-owner", authentication.getName());
        });
        verify(users, never()).save(any());
    }

    @Test void resolverKeepsExistingDatabaseOwnerId() {
        when(users.findById(id)).thenReturn(Optional.of(User.builder().id(id).firebaseUid("fixture-owner").build()));
        CurrentUserArgumentResolver resolver = new CurrentUserArgumentResolver(users, properties());
        assertEquals(id, resolver.resolveArgument(null, null, null, null));
        verify(users, never()).save(any());
    }

    @Test void rejectsMissingOwnerSetting() {
        SingleOwnerProperties p = properties();
        p.setUserId(null);
        assertThrows(IllegalStateException.class, () -> new SingleOwnerFilter(p, users));
        verifyNoInteractions(users);
    }

    @Test void rejectsUnknownOrSoftDeletedOwnerInsteadOfProvisioning() {
        when(users.findById(id)).thenReturn(Optional.empty());
        assertThrows(IllegalStateException.class, () -> new SingleOwnerFilter(properties(), users));
        verify(users, never()).save(any());
    }
}
