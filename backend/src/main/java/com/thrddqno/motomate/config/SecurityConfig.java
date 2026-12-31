package com.thrddqno.motomate.config;

import com.thrddqno.motomate.security.CurrentUserArgumentResolver;
import com.thrddqno.motomate.security.SingleOwnerFilter;
import com.thrddqno.motomate.security.SyncTokenFilter;
import com.thrddqno.motomate.repository.UserRepository;
import org.springframework.beans.factory.ObjectProvider;
import com.thrddqno.motomate.security.FirebaseSessionCookieFilter;
import com.thrddqno.motomate.dto.ApiResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.ExceptionHandlingConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableConfigurationProperties({AuthSessionProperties.class, SingleOwnerProperties.class})
public class SecurityConfig implements WebMvcConfigurer {

    private final ObjectProvider<FirebaseSessionCookieFilter> firebaseSessionCookieFilter;
    private final SingleOwnerProperties singleOwner;
    private final UserRepository users;
    private final CurrentUserArgumentResolver currentUserArgumentResolver;
    private final String[] allowedOrigins;
    private final String[] allowedOriginPatterns;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public SecurityConfig(
            ObjectProvider<FirebaseSessionCookieFilter> firebaseSessionCookieFilter,
            SingleOwnerProperties singleOwner,
            UserRepository users,
            CurrentUserArgumentResolver currentUserArgumentResolver,
            @Value("${app.cors.allowed-origins:}") String allowedOrigins,
            @Value("${app.cors.allowed-origin-patterns:}") String allowedOriginPatterns) {
        this.firebaseSessionCookieFilter = firebaseSessionCookieFilter;
        this.singleOwner = singleOwner;
        this.users = users;
        this.currentUserArgumentResolver = currentUserArgumentResolver;
        this.allowedOrigins = splitCsv(allowedOrigins);
        this.allowedOriginPatterns = splitCsv(allowedOriginPatterns);
    }

    /** The only endpoint reachable from the LAN. It needs its own token because single-owner mode trusts every caller. */
    @Bean
    @Order(1)
    public SecurityFilterChain syncFilterChain(HttpSecurity http, @Value("${app.sync.token:}") String token) throws Exception {
        return http
            .securityMatcher("/api/v1/sync/**")
            .cors(cors -> {})
            // Safe without CSRF: the token is sent explicitly, never attached by a browser.
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(this::jsonErrors)
            .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
            .addFilterBefore(new SyncTokenFilter(singleOwner.isEnabled() ? token : ""), UsernamePasswordAuthenticationFilter.class)
            .build();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> {})
            .csrf(csrf -> {
                CsrfTokenRequestAttributeHandler requestHandler = new CsrfTokenRequestAttributeHandler();
                requestHandler.setCsrfRequestAttributeName("_csrf");

                csrf
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        .csrfTokenRequestHandler(requestHandler)
                        // Every request authenticates afresh here, and the default treats each one as a new
                        // login and deletes the token cookie. Writes still need a matching cookie and header.
                        .sessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy());
            })
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(this::jsonErrors)
            .authorizeHttpRequests(auth -> {
                if (singleOwner.isEnabled()) {
                    auth.requestMatchers(HttpMethod.POST, "/api/v1/auth/session", "/api/v1/auth/logout").denyAll();
                }
                auth
                .requestMatchers("/api/health").permitAll()
                .requestMatchers("/swagger-ui/**", "/v3/api-docs/**", "/swagger-ui.html").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/auth/csrf").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/session").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/logout").permitAll()
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                .anyRequest().authenticated();
            });

        if (singleOwner.isEnabled()) {
            http.addFilterBefore(new SingleOwnerFilter(singleOwner, users), UsernamePasswordAuthenticationFilter.class);
        } else {
            http.addFilterBefore(firebaseSessionCookieFilter.getObject(), UsernamePasswordAuthenticationFilter.class);
        }

        return http.build();
    }

    private void jsonErrors(ExceptionHandlingConfigurer<HttpSecurity> exceptions) {
        exceptions
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setStatus(HttpStatus.UNAUTHORIZED.value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    objectMapper.writeValue(response.getWriter(), ApiResponse.error("Authentication required", List.of("Authentication required")));
                })
                .accessDeniedHandler((request, response, accessDeniedException) -> {
                    response.setStatus(HttpStatus.FORBIDDEN.value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    objectMapper.writeValue(response.getWriter(), ApiResponse.error("Access denied", List.of("Access denied")));
                });
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowCredentials(true);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN"));

        if (allowedOrigins.length > 0) {
            configuration.setAllowedOrigins(Arrays.asList(allowedOrigins));
        }

        if (allowedOriginPatterns.length > 0) {
            configuration.setAllowedOriginPatterns(Arrays.asList(allowedOriginPatterns));
        }

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Override
    public void addCorsMappings(org.springframework.web.servlet.config.annotation.CorsRegistry registry) {
        org.springframework.web.servlet.config.annotation.CorsRegistration cors = registry.addMapping("/**")
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("Content-Type", "X-XSRF-TOKEN")
                .allowCredentials(true);

        if (allowedOrigins.length > 0) {
            cors.allowedOrigins(allowedOrigins);
        }

        if (allowedOriginPatterns.length > 0) {
            cors.allowedOriginPatterns(allowedOriginPatterns);
        }
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(currentUserArgumentResolver);
    }

    private String[] splitCsv(String value) {
        if (value == null || value.isBlank()) {
            return new String[0];
        }

        return java.util.Arrays.stream(value.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isBlank())
                .toArray(String[]::new);
    }
}
