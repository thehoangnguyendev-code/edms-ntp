package com.eqms.config;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import javax.net.ssl.SSLContext;
import java.util.Arrays;
import java.util.List;

/**
 * Says whether THIS JVM can negotiate the post-quantum hybrid key exchange when the backend calls other servers over TLS
 * (SMTP, Microsoft Graph, AI providers, storage). Measured: Java 21 cannot; Temurin 25.0.5 can and uses it by default (JEP 527
 * reached the 25 line). Nothing is configured here: the application only reports the fact, so an older or different JVM shows up
 * as a 0 (eqms.pqc.jvm.hybrid.tls.supported) and a log line, and the cryptography inventory can be kept true.
 */
@Component
public class PqcRuntimeProbe implements MeterBinder {

    public static final String HYBRID_GROUP = "X25519MLKEM768";
    private static final Logger log = LoggerFactory.getLogger(PqcRuntimeProbe.class);

    private final boolean hybridTls;

    public PqcRuntimeProbe() {
        this(supportedGroups());
    }

    PqcRuntimeProbe(List<String> namedGroups) {
        this.hybridTls = namedGroups.contains(HYBRID_GROUP);
        log.info("Post-quantum runtime: Java {}, outgoing TLS hybrid key exchange {} ({}).", Runtime.version().feature(),
                hybridTls ? "SUPPORTED" : "not supported by this JVM", HYBRID_GROUP);
    }

    boolean hybridTlsSupported() {
        return hybridTls;
    }

    @Override
    public void bindTo(MeterRegistry registry) {
        Gauge.builder("eqms.pqc.jvm.hybrid.tls.supported", () -> hybridTls ? 1 : 0).register(registry);
        Gauge.builder("eqms.pqc.jvm.feature.version", () -> Runtime.version().feature()).register(registry);
    }

    /** True when this JVM offers the hybrid group for outgoing TLS (read by System Information). */
    public static boolean jvmSupportsHybridTls() {
        return supportedGroups().contains(HYBRID_GROUP);
    }

    private static List<String> supportedGroups() {
        try {
            String[] groups = SSLContext.getDefault().getSupportedSSLParameters().getNamedGroups();
            return groups == null ? List.of() : Arrays.asList(groups);
        } catch (Exception | LinkageError unknown) {
            return List.of();
        }
    }
}
