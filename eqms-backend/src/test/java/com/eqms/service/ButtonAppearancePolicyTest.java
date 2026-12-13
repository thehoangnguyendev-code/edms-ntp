package com.eqms.service;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class ButtonAppearancePolicyTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test void acceptsOnlyKnownPresentationTokensAndReset() throws Exception {
        for (String value : new String[] {"null", "{}", "{\"radius\":\"pill\",\"variants\":{\"destructive\":\"outline\"},\"sizes\":{\"sm\":\"lg\",\"icon\":\"icon-sm\"}}"}) {
            var general = mapper.readTree("{\"appearance\":{\"buttonAppearance\":" + value + "}}");
            assertDoesNotThrow(() -> ButtonAppearancePolicy.validate(general));
        }
        assertNull(ButtonAppearancePolicy.publicValue(mapper.readTree("{}")));
    }

    @Test void rejectsCssInjectionUnknownKeysInvalidShapesAndIconMixing() throws Exception {
        for (String value : new String[] {"[]", "\"pill\"", "{\"radius\":\"url(evil)\"}", "{\"css\":\"display:none\"}", "{\"variants\":{\"destructive\":\"link\"}}", "{\"variants\":{\"default\":true}}", "{\"sizes\":{\"icon\":\"xl\"}}", "{\"sizes\":{\"sm\":\"icon\"}}", "{\"sizes\":[]}"}) {
            var general = mapper.readTree("{\"appearance\":{\"buttonAppearance\":" + value + "}}");
            assertThrows(IllegalArgumentException.class, () -> ButtonAppearancePolicy.validate(general), value);
        }
    }

    @Test void publicResponseDropsMalformedOrPrivateFieldsRatherThanPublishingRawJson() throws Exception {
        var appearance = mapper.readTree("{\"buttonAppearance\":{\"radius\":\"pill\",\"private\":\"secret\",\"variants\":{\"default\":\"soft\",\"destructive\":\"link\",\"unknown\":\"outline\"},\"sizes\":{\"icon\":\"lg\",\"sm\":\"default\"}}}");
        assertEquals(mapper.readTree("{\"radius\":\"pill\",\"variants\":{\"default\":\"soft\"},\"sizes\":{\"sm\":\"default\"}}"), ButtonAppearancePolicy.publicValue(appearance));
    }
}
