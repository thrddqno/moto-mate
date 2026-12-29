package com.thrddqno.motomate.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;

@Service
public class DeviceTokenCryptoService {

    private static final String ENCRYPTION_ALGORITHM = "AES/GCM/NoPadding";
    private static final String HMAC_ALGORITHM = "HmacSHA256";
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_BYTES = 12;

    private final SecureRandom secureRandom = new SecureRandom();
    private final SecretKeySpec encryptionKey;
    private final SecretKeySpec hashKey;
    private final String keyVersion;

    public DeviceTokenCryptoService(
            @Value("${security.device-token.encryption-key-base64:${DEVICE_TOKEN_ENCRYPTION_KEY_BASE64:}}") String encryptionKeyBase64,
            @Value("${security.device-token.hash-key-base64:${DEVICE_TOKEN_HASH_KEY_BASE64:}}") String hashKeyBase64,
            @Value("${security.device-token.key-version:${DEVICE_TOKEN_KEY_VERSION:v1}}") String keyVersion) {
        this.encryptionKey = new SecretKeySpec(decodeKey(encryptionKeyBase64, "encryption"), "AES");
        this.hashKey = new SecretKeySpec(decodeKey(hashKeyBase64, "hash"), HMAC_ALGORITHM);
        if (encryptionKeyBase64.equals(hashKeyBase64)) {
            throw new IllegalStateException("Device token encryption and hash keys must be different secrets");
        }
        this.keyVersion = keyVersion;
    }

    public EncryptedDeviceToken encrypt(String token) {
        String tokenHash = hash(token);
        byte[] iv = new byte[IV_BYTES];
        secureRandom.nextBytes(iv);

        try {
            Cipher cipher = Cipher.getInstance(ENCRYPTION_ALGORITHM);
            cipher.init(Cipher.ENCRYPT_MODE, encryptionKey, new GCMParameterSpec(GCM_TAG_BITS, iv));
            cipher.updateAAD(tokenHash.getBytes(StandardCharsets.UTF_8));
            byte[] ciphertext = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            return new EncryptedDeviceToken(
                    Base64.getEncoder().encodeToString(ciphertext),
                    Base64.getEncoder().encodeToString(iv),
                    tokenHash,
                    keyVersion
            );
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Failed to encrypt device token", e);
        }
    }

    public String decrypt(String ciphertextBase64, String ivBase64, String tokenHash) {
        try {
            Cipher cipher = Cipher.getInstance(ENCRYPTION_ALGORITHM);
            byte[] iv = Base64.getDecoder().decode(ivBase64);
            cipher.init(Cipher.DECRYPT_MODE, encryptionKey, new GCMParameterSpec(GCM_TAG_BITS, iv));
            cipher.updateAAD(tokenHash.getBytes(StandardCharsets.UTF_8));
            byte[] plaintext = cipher.doFinal(Base64.getDecoder().decode(ciphertextBase64));
            return new String(plaintext, StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("Failed to decrypt device token", e);
        }
    }

    public String hash(String token) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(hashKey);
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(token.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Failed to hash device token", e);
        }
    }

    private static byte[] decodeKey(String keyBase64, String keyName) {
        if (keyBase64 == null || keyBase64.isBlank()) {
            throw new IllegalStateException("Missing device token " + keyName + " key");
        }

        byte[] key;
        try {
            key = Base64.getDecoder().decode(keyBase64);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("Device token " + keyName + " key must be valid Base64", e);
        }

        if (key.length != 32) {
            throw new IllegalStateException("Device token " + keyName + " key must be 32 bytes after Base64 decoding");
        }
        return key;
    }

    public record EncryptedDeviceToken(String ciphertext, String iv, String hash, String keyVersion) {
    }
}
