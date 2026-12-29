package com.thrddqno.motomate.service;

import com.google.firebase.messaging.*;
import com.thrddqno.motomate.entity.DeviceToken;
import com.thrddqno.motomate.repository.DeviceTokenRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationService {

    private final DeviceTokenRepository deviceTokenRepository;
    private final DeviceTokenCryptoService deviceTokenCryptoService;

    @Transactional
    public void sendNotification(UUID userId, String title, String body) {
        List<DeviceToken> deviceTokens = deviceTokenRepository.findByUserId(userId);

        if (deviceTokens.isEmpty()) {
            log.warn("No device tokens found for user {}", userId);
            return;
        }

        List<TokenDeliveryTarget> deliveryTargets = new ArrayList<>();
        for (DeviceToken deviceToken : deviceTokens) {
            try {
                deliveryTargets.add(new TokenDeliveryTarget(
                        deviceToken,
                        deviceTokenCryptoService.decrypt(
                                deviceToken.getTokenCiphertext(),
                                deviceToken.getTokenIv(),
                                deviceToken.getTokenHash()
                        )
                ));
            } catch (IllegalStateException e) {
                deviceTokenRepository.deleteByIdAndUserId(deviceToken.getId(), userId);
                log.warn("Removed unreadable device token for user {}", userId);
            }
        }

        if (deliveryTargets.isEmpty()) {
            log.warn("No readable device tokens found for user {}", userId);
            return;
        }

        List<String> tokens = deliveryTargets.stream()
                .map(TokenDeliveryTarget::token)
                .toList();

        try {
            MulticastMessage message = MulticastMessage.builder()
                    .addAllTokens(tokens)
                    .putData("title", title)
                    .putData("body", body)
                    .setNotification(Notification.builder()
                            .setTitle(title)
                            .setBody(body)
                            .build())
                    .build();

            BatchResponse response = FirebaseMessaging.getInstance().sendEachForMulticast(message);

            log.info("Sent notification to user {}: {} success, {} failure",
                    userId, response.getSuccessCount(), response.getFailureCount());

            for (int i = 0; i < response.getResponses().size(); i++) {
                SendResponse sendResponse = response.getResponses().get(i);
                if (!sendResponse.isSuccessful()) {
                    FirebaseMessagingException exception = sendResponse.getException();
                    if (isUnregisteredToken(exception)) {
                        DeviceToken invalidToken = deliveryTargets.get(i).deviceToken();
                        deviceTokenRepository.deleteByIdAndUserId(invalidToken.getId(), userId);
                        log.info("Removed invalid device token for user {}", userId);
                    } else {
                        log.error("Failed to send notification: {}", exception == null ? "unknown Firebase error" : exception.getMessage());
                    }
                }
            }
        } catch (FirebaseMessagingException e) {
            log.error("Failed to send notification to user {}: {}", userId, e.getMessage());
        }
    }

    public void sendMaintenanceReminder(UUID userId, String bikeName, String taskName, String message) {
        String title = "Moto Mate Reminder";
        String body = String.format("%s for %s: %s", taskName, bikeName, message);
        sendNotification(userId, title, body);
    }

    private boolean isUnregisteredToken(FirebaseMessagingException exception) {
        if (exception == null) {
            return false;
        }
        MessagingErrorCode errorCode = exception.getMessagingErrorCode();
        return errorCode == MessagingErrorCode.UNREGISTERED || errorCode == MessagingErrorCode.INVALID_ARGUMENT;
    }

    private record TokenDeliveryTarget(DeviceToken deviceToken, String token) {
    }
}
