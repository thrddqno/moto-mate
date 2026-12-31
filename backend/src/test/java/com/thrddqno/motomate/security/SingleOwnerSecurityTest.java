package com.thrddqno.motomate.security;

import com.thrddqno.motomate.config.SecurityConfig;
import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.Authentication;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(SingleOwnerSecurityTest.Config.class)
@WebAppConfiguration
@TestPropertySource(properties = {
        "app.single-owner.enabled=true",
        "app.single-owner.user-id=10000000-0000-0000-0000-000000000001",
        "app.cors.allowed-origins=http://localhost:4173",
        "app.sync.token=test-sync-token-0123456789"
})
class SingleOwnerSecurityTest {
    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    @Import({SecurityConfig.class, Probe.class})
    static class Config {
        @Bean UserRepository users() {
            UserRepository users = mock(UserRepository.class);
            when(users.findById(UUID.fromString("10000000-0000-0000-0000-000000000001")))
                    .thenReturn(Optional.of(User.builder().firebaseUid("fixture-owner").build()));
            return users;
        }
        @Bean CurrentUserArgumentResolver currentUser(UserRepository users, com.thrddqno.motomate.config.SingleOwnerProperties properties) {
            return new CurrentUserArgumentResolver(users, properties);
        }
    }
    @RestController
    static class Probe {
        @GetMapping("/api/v1/probe") String get(Authentication auth) { return auth.getName(); }
        @PostMapping("/api/v1/probe") String post(Authentication auth) { return auth.getName(); }
        @GetMapping("/api/v1/auth/csrf") String csrf(org.springframework.security.web.csrf.CsrfToken token) { return token.getToken(); }
        @PostMapping("/api/v1/sync") String sync(Authentication auth) { return auth.getName(); }
    }
    @Autowired WebApplicationContext context;
    MockMvc mvc;
    @BeforeEach void setup() { mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build(); }

    @Test void opensAsOwnerWithoutLogin() throws Exception {
        mvc.perform(get("/api/v1/probe")).andExpect(status().isOk()).andExpect(content().string("fixture-owner"));
    }
    @Test void writeWithoutCsrfIsRejected() throws Exception {
        mvc.perform(post("/api/v1/probe")).andExpect(status().isForbidden());
    }
    @Test void writeWithCsrfUsesOwner() throws Exception {
        mvc.perform(post("/api/v1/probe").with(csrf().asHeader()))
                .andExpect(status().isOk()).andExpect(content().string("fixture-owner"));
    }
    @DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD) // csrf() in other tests swaps out the cookie store
    @Test void oneTokenCoversSeveralWritesWithReadsBetween() throws Exception {
        var issued = mvc.perform(get("/api/v1/auth/csrf")).andReturn().getResponse();
        String token = issued.getContentAsString();
        var cookie = issued.getCookie("XSRF-TOKEN");
        for (int i = 0; i < 3; i++) {
            // A Set-Cookie here would replace or delete the browser's token, so its next write would fail.
            mvc.perform(get("/api/v1/probe").cookie(cookie))
                    .andExpect(status().isOk()).andExpect(cookie().doesNotExist("XSRF-TOKEN"));
            mvc.perform(post("/api/v1/probe").cookie(cookie).header("X-XSRF-TOKEN", token))
                    .andExpect(status().isOk()).andExpect(cookie().doesNotExist("XSRF-TOKEN"));
        }
    }
    @DirtiesContext(methodMode = DirtiesContext.MethodMode.BEFORE_METHOD) // csrf() in other tests swaps out the cookie store
    @Test void writeWithAWrongTokenIsRejected() throws Exception {
        var cookie = mvc.perform(get("/api/v1/auth/csrf")).andReturn().getResponse().getCookie("XSRF-TOKEN");
        mvc.perform(post("/api/v1/probe").cookie(cookie)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/probe").cookie(cookie).header("X-XSRF-TOKEN", "wrong")).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/probe").header("X-XSRF-TOKEN", cookie.getValue())).andExpect(status().isForbidden());
    }
    @Test void foreignOriginIsRejected() throws Exception {
        mvc.perform(get("/api/v1/probe").header("Origin", "https://untrusted.example"))
                .andExpect(status().isForbidden());
    }
    @Test void noLoginOrLogoutEndpointsInLocalMode() throws Exception {
        mvc.perform(post("/api/v1/auth/session").with(csrf())).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/logout").with(csrf())).andExpect(status().isForbidden());
    }
    @Test void syncAcceptsOnlyTheConfiguredToken() throws Exception {
        mvc.perform(post("/api/v1/sync")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/sync").with(csrf().asHeader())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/sync").header("Authorization", "Bearer wrong")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/sync").header("Authorization", "Bearer test-sync-token-0123456789"))
                .andExpect(status().isOk()).andExpect(content().string("phone"));
    }
    @Test void syncTokenDoesNotBypassCsrfElsewhere() throws Exception {
        mvc.perform(post("/api/v1/probe").header("Authorization", "Bearer test-sync-token-0123456789"))
                .andExpect(status().isForbidden());
    }
}
