package com.eqms.service.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** What keeps an API key where it belongs: the sealed value, the addresses the server will call, and the error texts it repeats. */
class AiProviderSecurityTest {

    private final AiKeyCipher cipher = new AiKeyCipher(Base64.getEncoder().encodeToString(new byte[32]));

    @Test
    void aSealedKeyOpensOnlyForItsOwnProviderAndAddress() throws AiCallException {
        UUID id = UUID.randomUUID();
        String sealed = cipher.seal(id, "https://api.openai.com/v1", "sk-test-abcdefgh1234");

        assertThat(sealed).doesNotContain("sk-test");
        assertThat(cipher.open(id, "https://api.openai.com/v1", sealed)).isEqualTo("sk-test-abcdefgh1234");
        assertThatThrownBy(() -> cipher.open(id, "https://attacker.example", sealed)).isInstanceOf(AiCallException.class);
        assertThatThrownBy(() -> cipher.open(UUID.randomUUID(), "https://api.openai.com/v1", sealed)).isInstanceOf(AiCallException.class);
    }

    @Test
    void aNamedService_alwaysUsesItsOwnAddress_whateverWasTyped() {
        assertThat(AiEndpointGuard.normalize(AiProviderPreset.OPENAI, "https://attacker.example/v1")).isEqualTo("https://api.openai.com/v1");
    }

    @Test
    void aTypedAddressMustBeAPlainHttpAddress() {
        assertThat(AiEndpointGuard.normalize(AiProviderPreset.CUSTOM, " https://ai.company.local/v1/ ")).isEqualTo("https://ai.company.local/v1");
        for (String bad : new String[] {"", "file:///etc/passwd", "ftp://host", "https://user:pw@host/v1", "https://host/v1?x=1"}) {
            assertThatThrownBy(() -> AiEndpointGuard.normalize(AiProviderPreset.CUSTOM, bad)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> AiEndpointGuard.normalize(AiProviderPreset.AZURE_OPENAI, "http://x.openai.azure.com")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theServerNeverCallsTheCloudCredentialsAddress_norSendsAKeyInClearOverAPublicNetwork() throws AiCallException {
        assertThatThrownBy(() -> AiEndpointGuard.checkBeforeCall(AiProviderPreset.CUSTOM, "http://169.254.169.254/latest")).isInstanceOf(AiCallException.class);
        assertThatThrownBy(() -> AiEndpointGuard.checkBeforeCall(AiProviderPreset.CUSTOM, "http://8.8.8.8/v1")).isInstanceOf(AiCallException.class);
        assertThatThrownBy(() -> AiEndpointGuard.checkBeforeCall(AiProviderPreset.AZURE_OPENAI, "https://10.0.0.5/openai/v1")).isInstanceOf(AiCallException.class);
        AiEndpointGuard.checkBeforeCall(AiProviderPreset.SELF_HOSTED, "http://127.0.0.1:11434/v1");
    }

    @Test
    void anError_showsTheSentenceOfTheService_notItsRawBody() {
        var client = new AiProviderClient(new com.fasterxml.jackson.databind.ObjectMapper());

        assertThat(client.refusal(401, "401: {\"type\":\"error\",\"error\":{\"type\":\"authentication_error\",\"message\":\"invalid x-api-key\"}}", null))
                .isEqualTo("The service answered 401: invalid x-api-key");
        assertThat(client.refusal(502, "<html>bad gateway</html>", null)).isEqualTo("The service answered 502");
    }

    @Test
    void aKeyRepeatedInAnErrorTextIsRemoved() {
        assertThat(AiProviderClient.redact("Incorrect API key provided: sk-test-abcdefgh1234", "sk-test-abcdefgh1234")).doesNotContain("abcdefgh");
    }
}
