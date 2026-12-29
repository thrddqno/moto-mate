package com.thrddqno.motomate.dto.request;

import com.thrddqno.motomate.enums.Platform;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RegisterDeviceTokenRequest {
    @NotBlank(message = "Token is required")
    @Size(max = 4096, message = "Token is too long")
    private String token;

    @NotNull(message = "Platform is required")
    private Platform platform;
}
