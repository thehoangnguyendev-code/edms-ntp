package com.eqms.service.backup;

import org.junit.jupiter.api.Test;

import java.net.InetAddress;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The allowed senders of the backup reports (DEC-BACKUP-2026-12-04-01): only addresses and ranges written as numbers are accepted, nothing is
 * looked up, a range narrower than /8 is refused, and a sender matches only the range it is inside.
 */
class BackupMonitoringSourceTest {

    private static boolean inside(String source, String address) throws Exception {
        BackupMonitoringSettingsService.Source parsed = BackupMonitoringSettingsService.parseSource(source);
        assertThat(parsed).as(source).isNotNull();
        return parsed.contains(InetAddress.getByName(address));
    }

    @Test
    void acceptsAddressesAndRangesWrittenAsNumbers() {
        for (String ok : new String[]{"127.0.0.1", "127.0.0.1/32", "172.19.0.0/16", "10.0.0.0/8", "192.168.1.0/24", "::1", "fd00::/8", "fd00:abcd::/64"}) {
            assertThat(BackupMonitoringSettingsService.parseSource(ok)).as(ok).isNotNull();
        }
    }

    @Test
    void refusesNamesWideRangesAndJunk() {
        for (String bad : new String[]{null, "", " ", "backend", "dead", "beef.local", "localhost", "0.0.0.0/0", "10.0.0.0/7", "172.19.0.0/33",
                "1.2.3", "1.2.3.4.5", "1.2.3.4/", "1.2.3.4/x", "::/0", "1.2.3.4; rm -rf /", "x".repeat(60)}) {
            assertThat(BackupMonitoringSettingsService.parseSource(bad)).as(String.valueOf(bad)).isNull();
        }
    }

    @Test
    void matchesOnlyInsideTheRange() throws Exception {
        assertThat(inside("172.19.0.0/16", "172.19.0.7")).isTrue();
        assertThat(inside("172.19.0.0/16", "172.19.255.254")).isTrue();
        assertThat(inside("172.19.0.0/16", "172.20.0.1")).isFalse();
        assertThat(inside("192.168.1.0/25", "192.168.1.127")).isTrue();
        assertThat(inside("192.168.1.0/25", "192.168.1.128")).isFalse();
        assertThat(inside("127.0.0.1", "127.0.0.1")).isTrue();
        assertThat(inside("127.0.0.1", "127.0.0.2")).isFalse();
        // an IPv4 range never matches an IPv6 sender and the other way round
        assertThat(inside("127.0.0.1", "::1")).isFalse();
        assertThat(inside("::1", "127.0.0.1")).isFalse();
    }
}
