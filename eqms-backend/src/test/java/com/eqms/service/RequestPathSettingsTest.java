package com.eqms.service;

import com.eqms.repository.SystemConfigurationRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** PERF-AUTH-CONFIG-2026-12-08, real database (rolled back): the settings checked on every request are read alone, and a change counts at once. */
@SpringBootTest
@Transactional
class RequestPathSettingsTest {

    @Autowired private SystemConfigurationService settings;
    @Autowired private JdbcTemplate jdbc;
    @MockitoSpyBean private SystemConfigurationRepository repository;

    private void general(String sql) {
        jdbc.update("update system_configurations set general_config = " + sql + " where config_key = 'default'");
    }

    private void security(String json) {
        jdbc.update("update system_configurations set security_config = security_config || cast(? as jsonb) where config_key = 'default'", json);
    }

    @Test
    void maintenanceModeIsReadAsBefore() {
        for (String[] stored : new String[][]{{"true", "true"}, {"false", "false"}, {"\"true\"", "true"}, {"1", "true"}, {"null", "false"}}) {
            general("jsonb_set(general_config, '{maintenanceMode}', cast('" + stored[0] + "' as jsonb))");
            assertEquals(Boolean.parseBoolean(stored[1]), settings.isMaintenanceModeEnabled(), "stored " + stored[0]);
        }
        general("general_config - 'maintenanceMode'");
        assertEquals(false, settings.isMaintenanceModeEnabled(), "never saved");
    }

    @Test
    void sessionAndPasswordRulesFollowAChangeAtOnceWithoutLoadingTheWholeRow() {
        security("{\"sessionTimeoutEnabled\": true, \"sessionTimeoutMinutes\": \"17\", \"sessionMaxLifetimeHours\": 5, \"enablePasswordExpiry\": true, \"passwordExpiryDays\": \"45\"}");
        clearInvocations(repository);
        assertEquals(17, settings.getSessionTimeoutMinutes());
        assertEquals(5, settings.getSessionMaxLifetimeHours());
        assertEquals(true, settings.isPasswordExpiryEnabled());
        assertEquals(45, settings.getPasswordExpiryDays());

        security("{\"sessionTimeoutEnabled\": false, \"sessionMaxLifetimeHours\": 0, \"enablePasswordExpiry\": false}");
        assertEquals(0, settings.getSessionTimeoutMinutes());
        assertEquals(0, settings.getSessionMaxLifetimeHours());
        assertEquals(false, settings.isPasswordExpiryEnabled());
        settings.isMaintenanceModeEnabled();

        verify(repository, never()).findByConfigKey(any());
    }
}
