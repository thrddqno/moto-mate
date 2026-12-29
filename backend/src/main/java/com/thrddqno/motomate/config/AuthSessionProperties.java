package com.thrddqno.motomate.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Data
@ConfigurationProperties(prefix = "app.auth.session-cookie")
public class AuthSessionProperties {
    private String name = "MOTO_MATE_SESSION";
    private long lifetimeSeconds = 604800;
    private boolean secure = false;
    private String sameSite = "Lax";
}
