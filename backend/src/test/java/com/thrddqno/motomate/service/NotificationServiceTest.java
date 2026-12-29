package com.thrddqno.motomate.service;

import com.google.firebase.messaging.BatchResponse;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.MulticastMessage;
import com.google.firebase.messaging.SendResponse;
import com.thrddqno.motomate.entity.DeviceToken;
import com.thrddqno.motomate.repository.DeviceTokenRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private DeviceTokenRepository deviceTokenRepository;

    @Mock
    private DeviceTokenCryptoService deviceTokenCryptoService;

    @Test
    void sendNotification_removesUnreadableTokenAndStillSendsReadableTokens() throws Exception {
        UUID userId = UUID.randomUUID();
        DeviceToken unreadableToken = deviceToken(UUID.randomUUID(), "bad-ciphertext", "bad-iv", "bad-hash");
        DeviceToken readableToken = deviceToken(UUID.randomUUID(), "ciphertext", "iv", "hash");

        when(deviceTokenRepository.findByUserId(userId)).thenReturn(List.of(unreadableToken, readableToken));
        when(deviceTokenCryptoService.decrypt("bad-ciphertext", "bad-iv", "bad-hash"))
                .thenThrow(new IllegalStateException("Failed to decrypt device token"));
        when(deviceTokenCryptoService.decrypt("ciphertext", "iv", "hash")).thenReturn("fcm-token");

        FirebaseMessaging firebaseMessaging = mock(FirebaseMessaging.class);
        BatchResponse batchResponse = mock(BatchResponse.class);
        SendResponse sendResponse = mock(SendResponse.class);
        when(batchResponse.getSuccessCount()).thenReturn(1);
        when(batchResponse.getFailureCount()).thenReturn(0);
        when(batchResponse.getResponses()).thenReturn(List.of(sendResponse));
        when(sendResponse.isSuccessful()).thenReturn(true);
        when(firebaseMessaging.sendEachForMulticast(any(MulticastMessage.class))).thenReturn(batchResponse);

        try (MockedStatic<FirebaseMessaging> mockedFirebaseMessaging = mockStatic(FirebaseMessaging.class)) {
            mockedFirebaseMessaging.when(FirebaseMessaging::getInstance).thenReturn(firebaseMessaging);

            new NotificationService(deviceTokenRepository, deviceTokenCryptoService)
                    .sendNotification(userId, "Title", "Body");
        }

        verify(deviceTokenRepository).deleteByIdAndUserId(unreadableToken.getId(), userId);
        verify(deviceTokenRepository, never()).deleteByIdAndUserId(readableToken.getId(), userId);
        verify(firebaseMessaging).sendEachForMulticast(any(MulticastMessage.class));
    }

    @Test
    void sendNotification_removesUnreadableTokensAndSkipsFirebaseWhenNoneRemain() {
        UUID userId = UUID.randomUUID();
        DeviceToken unreadableToken = deviceToken(UUID.randomUUID(), "bad-ciphertext", "bad-iv", "bad-hash");

        when(deviceTokenRepository.findByUserId(userId)).thenReturn(List.of(unreadableToken));
        when(deviceTokenCryptoService.decrypt("bad-ciphertext", "bad-iv", "bad-hash"))
                .thenThrow(new IllegalStateException("Failed to decrypt device token"));

        new NotificationService(deviceTokenRepository, deviceTokenCryptoService)
                .sendNotification(userId, "Title", "Body");

        verify(deviceTokenRepository).deleteByIdAndUserId(unreadableToken.getId(), userId);
    }

    private DeviceToken deviceToken(UUID id, String ciphertext, String iv, String hash) {
        return DeviceToken.builder()
                .id(id)
                .tokenCiphertext(ciphertext)
                .tokenIv(iv)
                .tokenHash(hash)
                .build();
    }
}
