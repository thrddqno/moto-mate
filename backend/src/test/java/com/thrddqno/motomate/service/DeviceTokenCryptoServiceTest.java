package com.thrddqno.motomate.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class DeviceTokenCryptoServiceTest {

    private static final String ENCRYPTION_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    private static final String HASH_KEY = "YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODk=";

    private final DeviceTokenCryptoService cryptoService = new DeviceTokenCryptoService(
            ENCRYPTION_KEY,
            HASH_KEY,
            "test"
    );

    @Test
    void encrypt_doesNotExposePlaintextAndCanDecrypt() {
        String token = "fcm-device-token-123";

        DeviceTokenCryptoService.EncryptedDeviceToken encryptedToken = cryptoService.encrypt(token);

        assertNotEquals(token, encryptedToken.ciphertext());
        assertFalse(encryptedToken.ciphertext().contains(token));
        assertEquals("test", encryptedToken.keyVersion());
        assertEquals(token, cryptoService.decrypt(
                encryptedToken.ciphertext(),
                encryptedToken.iv(),
                encryptedToken.hash()
        ));
    }

    @Test
    void hash_isStableForLookup() {
        String token = "fcm-device-token-123";

        assertEquals(cryptoService.hash(token), cryptoService.hash(token));
        assertNotEquals(cryptoService.hash(token), cryptoService.hash("different-token"));
    }
}
