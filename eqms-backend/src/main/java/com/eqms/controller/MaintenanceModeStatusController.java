package com.eqms.controller;

import com.eqms.service.SystemConfigurationService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Public read of the Maintenance Mode switch (System Administration > Configuration > General): the maintenance page asks it, without a
 * session, to know when it may leave. A failed read answers as an error and the page stays; it does not open the system.
 * The maintenance window of the former backup agent was removed (DEC-BACKUP-2026-12-04-01).
 */
@RestController
@RequestMapping("/system")
public class MaintenanceModeStatusController {

    private final SystemConfigurationService configuration;

    public MaintenanceModeStatusController(SystemConfigurationService configuration) {
        this.configuration = configuration;
    }

    @GetMapping("/maintenance-status")
    public ResponseEntity<Map<String, Boolean>> status() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("maintenanceMode", configuration.isMaintenanceModeEnabled()));
    }
}
