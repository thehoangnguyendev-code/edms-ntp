package com.eqms.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class NavigationProgressTest {
    @Test
    void acceptsOnlyBooleansAndAllowsOlderSettings() throws Exception {
        var mapper = new ObjectMapper();
        SystemConfigurationService.validateNavigationProgress(mapper.readTree("{}"));
        for (String value : new String[]{"true", "false", "null", "1", "\"true\"", "{}"}) {
            var general = mapper.readTree("{\"appearance\":{\"headerNavigationProgress\":" + value + "}}");
            if (value.equals("true") || value.equals("false")) {
                SystemConfigurationService.validateNavigationProgress(general);
            } else {
                assertThrows(IllegalArgumentException.class, () -> SystemConfigurationService.validateNavigationProgress(general));
            }
        }
    }
}
