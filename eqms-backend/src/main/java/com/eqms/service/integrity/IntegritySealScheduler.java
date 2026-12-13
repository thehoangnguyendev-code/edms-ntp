package com.eqms.service.integrity;

import com.eqms.service.DistributedSchedulerLockService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;

/** Daily: seal the new audit rows, then check the seals. One server at a time (Redis lease), like the other nightly jobs. */
@Component
public class IntegritySealScheduler {

    private static final Logger log = LoggerFactory.getLogger(IntegritySealScheduler.class);

    private final IntegritySealService service;
    private final DistributedSchedulerLockService lock;

    IntegritySealScheduler(IntegritySealService service, DistributedSchedulerLockService lock) {
        this.service = service;
        this.lock = lock;
    }

    @Scheduled(cron = "${app.integrity-seal.cron:0 30 1 * * *}")
    public void run() {
        if (!service.enabled()) {
            return;
        }
        try (var lease = lock.tryAcquire("audit-integrity-seal", Duration.ofMinutes(60))) {
            if (!lease.acquired()) {
                log.warn("Skipping the audit integrity seal run: another instance holds the lease or Redis is unavailable");
                return;
            }
            try {
                service.sealPending();
                var report = service.verify(false);
                if (!report.ok()) {
                    // The gauge eqms_integrity_seal_failures raises the alert; the details are here.
                    report.problems().forEach(problem -> log.error("Audit integrity seal check: {}", problem.describe()));
                }
            } catch (RuntimeException failure) {
                log.error("Audit integrity seal run failed: {}", failure.getMessage(), failure);
            }
        }
    }
}
