package com.eqms.repository;

import com.eqms.entity.SystemConfiguration;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface SystemConfigurationRepository extends JpaRepository<SystemConfiguration, UUID> {
    Optional<SystemConfiguration> findByConfigKey(String configKey);

    // PERF-AUTH-CONFIG-2026-12-08: what every signed-in request checks, read without the rest of the row (the General settings carry the images).
    @Query("select s.securityConfig from SystemConfiguration s where s.configKey = :key")
    Optional<JsonNode> findSecurityConfig(@Param("key") String configKey);

    /** The Maintenance Mode value as JSON text, "false" when the setting was never saved; empty only when there is no configuration row. */
    @Query(value = "select coalesce(cast(general_config -> 'maintenanceMode' as text), 'false') from system_configurations where config_key = :key", nativeQuery = true)
    Optional<String> findMaintenanceModeJson(@Param("key") String configKey);
}
