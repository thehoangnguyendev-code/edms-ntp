package com.eqms.service.report;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/** REPORT-TIME-ZONE-2026-12-02: a report prints the time of the site (UTC+7); no column is read in the time zone of the database session, and a UTC column is read as UTC. */
class ReportTimeZoneTest {

    @Test
    void aTimestamptzColumnIsMovedToTheSiteZoneInTheQueryItself() {
        assertThat(ReportQueryKit.timestamp("u.last_login_at"))
                .isEqualTo("to_char((u.last_login_at) at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS')");
    }

    @Test
    void aColumnWithoutTimeZoneThatHoldsUtcIsReadAsUtcFirst() {
        // 2026-12-02 01:11:06 stored by the application is 08:11:06 at the site
        assertThat(ReportQueryKit.utcTimestamp("cc.distributed_at"))
                .isEqualTo("to_char(((cc.distributed_at) at time zone 'UTC') at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS')");
    }

    @Test
    void theDayOfAFilterIsTheDayOfTheSiteNotOfTheDatabaseSession() {
        assertThat(ReportQueryKit.day("a.created_at")).isEqualTo("((a.created_at) at time zone 'Asia/Ho_Chi_Minh')::date");
        assertThat(ReportQueryKit.utcDay("cc.expiry_date")).isEqualTo("(((cc.expiry_date) at time zone 'UTC') at time zone 'Asia/Ho_Chi_Minh')::date");
        assertThat(ReportQueryKit.TODAY).isEqualTo("(now() at time zone 'Asia/Ho_Chi_Minh')::date");
    }

    @Test
    void aPlainDateHasNoTimeToMove() {
        assertThat(ReportQueryKit.dateText("r.legacy_historical_approval_date")).isEqualTo("to_char(r.legacy_historical_approval_date, 'YYYY-MM-DD')");
    }

    /** A new provider must not bring back a day or a time that depends on the session of the database. */
    @Test
    void noProviderReadsADayOrATimeInTheSessionZone() throws IOException {
        Path folder = Path.of("src/main/java/com/eqms/service/report");
        try (Stream<Path> files = Files.list(folder)) {
            for (Path file : files.filter(f -> f.getFileName().toString().endsWith("MetadataProvider.java")).toList()) {
                String source = Files.readString(file);
                assertThat(source).as(file + " must not use ::date on a column; use ReportQueryKit.day / utcDay").doesNotContainPattern("\"[a-z]+[.][a-z_]+::date\"");
                assertThat(source).as(file + " must not use current_date; use ReportQueryKit.TODAY").doesNotContain("current_date");
            }
        }
    }
}
