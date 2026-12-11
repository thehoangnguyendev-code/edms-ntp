package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** assistant/places.json is written by hand: every screen it names must be a screen of the menu. */
class AssistantPlacesTest {

    @Test
    void everyPlaceNamesAScreenOfTheMenu_andAButton() throws Exception {
        try (InputStream file = getClass().getResourceAsStream("/navigation/menu-names.json")) {
            Map<String, Object> menu = new ObjectMapper().readValue(file, new TypeReference<>() {});
            assertThat(AssistantPrerequisites.PLACES).isNotEmpty().allSatisfy(place -> {
                assertThat(menu).containsKey(place.page());
                assertThat(place.button()).isNotBlank();
            });
        }
    }
}
