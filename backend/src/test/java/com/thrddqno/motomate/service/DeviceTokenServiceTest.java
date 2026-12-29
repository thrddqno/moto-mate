package com.thrddqno.motomate.service;

import com.thrddqno.motomate.entity.DeviceToken;
import com.thrddqno.motomate.entity.User;
import com.thrddqno.motomate.enums.Platform;
import com.thrddqno.motomate.repository.DeviceTokenRepository;
import com.thrddqno.motomate.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DeviceTokenServiceTest {

    @Mock
    private DeviceTokenRepository deviceTokenRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private DeviceTokenCryptoService deviceTokenCryptoService;

    @InjectMocks
    private DeviceTokenService deviceTokenService;

    private User user;

    private UUID userId;

    private DeviceTokenCryptoService.EncryptedDeviceToken encryptedToken;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        user = User.builder().id(userId).email("test@example.com").build();
        encryptedToken = new DeviceTokenCryptoService.EncryptedDeviceToken(
                "ciphertext",
                "iv",
                "hash",
                "v1"
        );
    }

    @Test
    void registerDeviceToken_savesEncryptedTokenOnly() {
        String rawToken = "raw-fcm-token";
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(deviceTokenCryptoService.encrypt(rawToken)).thenReturn(encryptedToken);
        when(deviceTokenRepository.findByTokenHash("hash")).thenReturn(Optional.empty());

        deviceTokenService.registerDeviceToken(rawToken, Platform.WEB, userId);

        ArgumentCaptor<DeviceToken> captor = ArgumentCaptor.forClass(DeviceToken.class);
        verify(deviceTokenRepository).save(captor.capture());
        DeviceToken savedToken = captor.getValue();
        assertEquals("ciphertext", savedToken.getTokenCiphertext());
        assertEquals("iv", savedToken.getTokenIv());
        assertEquals("hash", savedToken.getTokenHash());
        assertEquals("v1", savedToken.getKeyVersion());
        assertNotEquals(rawToken, savedToken.getTokenCiphertext());
    }

    @Test
    void registerDeviceToken_updatesExistingTokenByHash() {
        DeviceToken existingToken = DeviceToken.builder()
                .tokenCiphertext("old-ciphertext")
                .tokenIv("old-iv")
                .tokenHash("hash")
                .keyVersion("old")
                .platform(Platform.IOS)
                .build();

        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(deviceTokenCryptoService.encrypt("raw-fcm-token")).thenReturn(encryptedToken);
        when(deviceTokenRepository.findByTokenHash("hash")).thenReturn(Optional.of(existingToken));

        deviceTokenService.registerDeviceToken("raw-fcm-token", Platform.WEB, userId);

        verify(deviceTokenRepository).save(existingToken);
        assertEquals("ciphertext", existingToken.getTokenCiphertext());
        assertEquals("iv", existingToken.getTokenIv());
        assertEquals("v1", existingToken.getKeyVersion());
        assertEquals(Platform.WEB, existingToken.getPlatform());
        assertEquals(user, existingToken.getUser());
    }

    @Test
    void unregisterDeviceToken_deletesByHashAndUser() {
        when(deviceTokenCryptoService.hash("raw-fcm-token")).thenReturn("hash");

        deviceTokenService.unregisterDeviceToken("raw-fcm-token", userId);

        verify(deviceTokenRepository).deleteByTokenHashAndUserId("hash", userId);
        verify(deviceTokenRepository, never()).delete(any(DeviceToken.class));
    }
}
