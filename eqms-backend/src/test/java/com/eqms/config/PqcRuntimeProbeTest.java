package com.eqms.config;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class PqcRuntimeProbeTest {

    @Test
    void reportsSupportOnlyWhenTheHybridGroupIsOffered() {
        assertThat(new PqcRuntimeProbe(List.of("x25519", "secp256r1")).hybridTlsSupported()).isFalse();
        assertThat(new PqcRuntimeProbe(List.of()).hybridTlsSupported()).isFalse();
        assertThat(new PqcRuntimeProbe(List.of("X25519MLKEM768", "x25519")).hybridTlsSupported()).isTrue();
    }

    @Test
    void publishesTheFactAsAGaugeAndNeverFailsOnTheRealJvm() {
        var registry = new SimpleMeterRegistry();
        var probe = new PqcRuntimeProbe();
        probe.bindTo(registry);
        assertThat(registry.get("eqms.pqc.jvm.hybrid.tls.supported").gauge().value()).isEqualTo(probe.hybridTlsSupported() ? 1.0 : 0.0);
        assertThat(registry.get("eqms.pqc.jvm.feature.version").gauge().value()).isGreaterThanOrEqualTo(21.0);
    }
}
