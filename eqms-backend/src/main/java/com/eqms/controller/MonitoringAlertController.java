package com.eqms.controller;

import com.eqms.service.MonitoringAlertNotifier;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The webhook of the monitoring server. It has no user session: SecurityConfig lets it in with the scrape token only, and the reverse proxy does not pass the path on
 * (nginx/snippets/locations.conf), so it is reached from inside the deployment alone.
 */
@RestController
@RequestMapping("/monitoring")
public class MonitoringAlertController {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Webhook(List<MonitoringAlertNotifier.Alert> alerts) {
    }

    private final MonitoringAlertNotifier notifier;

    public MonitoringAlertController(MonitoringAlertNotifier notifier) {
        this.notifier = notifier;
    }

    @PostMapping("/alerts")
    public ResponseEntity<Void> alerts(@RequestBody Webhook webhook) {
        notifier.send(webhook.alerts());
        return ResponseEntity.noContent().build();
    }
}
