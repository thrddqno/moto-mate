package com.thrddqno.motomate.security;

import com.thrddqno.motomate.config.SingleOwnerProperties;
import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Fixed identity for the explicitly enabled, loopback-only deployment. Never provisions a user. */
public final class SingleOwnerFilter extends OncePerRequestFilter {
    private final UUID ownerId;
    private final UserRepository users;

    public SingleOwnerFilter(SingleOwnerProperties properties, UserRepository users) {
        this.ownerId = properties.getUserId();
        this.users = users;
        if (ownerId == null) {
            throw new IllegalStateException("SINGLE_OWNER_USER_ID must identify an existing owner");
        }
        requireOwner();
    }

    private User requireOwner() {
        return users.findById(ownerId).orElseThrow(() ->
                new IllegalStateException("Configured single owner does not exist or was deleted"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        User owner = requireOwner();
        FirebasePrincipal principal = new FirebasePrincipal(owner.getFirebaseUid(), owner.getEmail(), owner.getDisplayName());
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of()));
        chain.doFilter(request, response);
    }
}
