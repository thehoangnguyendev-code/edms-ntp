package com.eqms.service.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.UUID;

/**
 * Seals the API keys of the AI providers (AES-GCM). The key is a separate sub-key derived from the persistent server key of the notification outbox, so a
 * deployment needs no new secret. The sealed value is bound to the provider and to its address: copied to another row or address it does not open.
 */
@Component
public class AiKeyCipher {
    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public AiKeyCipher(@Value("${app.notifications.outbox-encryption-key:}") String encoded) {
        try {
            byte[] master = Base64.getDecoder().decode(encoded);
            if (master.length != 32) throw new IllegalStateException("The server encryption key must be a Base64 encoded 32-byte key");
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(master, "HmacSHA256"));
            this.key = new SecretKeySpec(mac.doFinal("eqms:ai-provider-api-key:v1".getBytes(StandardCharsets.UTF_8)), "AES");
            Arrays.fill(master, (byte) 0);
        } catch (GeneralSecurityException | IllegalArgumentException invalid) {
            throw new IllegalStateException("The server encryption key must be a Base64 encoded 32-byte key");
        }
    }

    public String seal(UUID providerId, String baseUrl, String apiKey) {
        try {
            byte[] nonce = new byte[12];
            random.nextBytes(nonce);
            Cipher cipher = cipher(Cipher.ENCRYPT_MODE, nonce, providerId, baseUrl);
            byte[] sealed = cipher.doFinal(apiKey.getBytes(StandardCharsets.UTF_8));
            byte[] all = Arrays.copyOf(nonce, nonce.length + sealed.length);
            System.arraycopy(sealed, 0, all, nonce.length, sealed.length);
            return Base64.getEncoder().encodeToString(all);
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("The API key could not be encrypted");
        }
    }

    public String open(UUID providerId, String baseUrl, String sealed) throws AiCallException {
        try {
            byte[] all = Base64.getDecoder().decode(sealed);
            Cipher cipher = cipher(Cipher.DECRYPT_MODE, Arrays.copyOf(all, 12), providerId, baseUrl);
            return new String(cipher.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException failure) {
            throw new AiCallException("The saved API key cannot be read; enter it again");
        }
    }

    private Cipher cipher(int mode, byte[] nonce, UUID providerId, String baseUrl) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, key, new GCMParameterSpec(128, nonce));
        cipher.updateAAD((providerId + "|" + baseUrl).getBytes(StandardCharsets.UTF_8));
        return cipher;
    }
}
