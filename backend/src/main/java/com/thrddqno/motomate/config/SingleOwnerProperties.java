package com.thrddqno.motomate.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.UUID;

@Data
@ConfigurationProperties(prefix = "app.single-owner")
public class SingleOwnerProperties {
    private boolean enabled;
    private UUID userId;
}
