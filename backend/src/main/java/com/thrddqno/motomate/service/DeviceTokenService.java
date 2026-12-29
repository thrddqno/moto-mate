package com.thrddqno.motomate.service;

import com.thrddqno.motomate.entity.DeviceToken;
import com.thrddqno.motomate.enums.Platform;
import com.thrddqno.motomate.repository.DeviceTokenRepository;
import com.thrddqno.motomate.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class DeviceTokenService {

    private final DeviceTokenRepository deviceTokenRepository;
    private final UserRepository userRepository;
    private final DeviceTokenCryptoService deviceTokenCryptoService;

    @Transactional
    public void registerDeviceToken(String token, Platform platform, UUID userId) {
        userRepository.findById(userId).ifPresent(user -> {
            DeviceTokenCryptoService.EncryptedDeviceToken encryptedToken = deviceTokenCryptoService.encrypt(token);
            deviceTokenRepository.findByTokenHash(encryptedToken.hash()).ifPresentOrElse(
                    existing -> {
                        existing.setPlatform(platform);
                        existing.setUser(user);
                        existing.setTokenCiphertext(encryptedToken.ciphertext());
                        existing.setTokenIv(encryptedToken.iv());
                        existing.setKeyVersion(encryptedToken.keyVersion());
                        existing.setLastSeenAt(Instant.now());
                        deviceTokenRepository.save(existing);
                        log.info("Updated device token for user {}", userId);
                    },
                    () -> {
                        DeviceToken deviceToken = DeviceToken.builder()
                                .tokenCiphertext(encryptedToken.ciphertext())
                                .tokenIv(encryptedToken.iv())
                                .tokenHash(encryptedToken.hash())
                                .keyVersion(encryptedToken.keyVersion())
                                .platform(platform)
                                .user(user)
                                .build();
                        deviceTokenRepository.save(deviceToken);
                        log.info("Registered new device token for user {}", userId);
                    }
            );
        });
    }

    @Transactional
    public void unregisterDeviceToken(String token, UUID userId) {
        deviceTokenRepository.deleteByTokenHashAndUserId(deviceTokenCryptoService.hash(token), userId);
        log.info("Unregistered device token for user {}", userId);
    }
}
