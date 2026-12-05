package com.eqms.service.backup;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** The Vietnamese title of a backup alert names the check in words, as the Backup Overview does. */
class BackupAlertVietnameseTest {

    @Test
    void namesTheCheckAndTheRecordNoticeInWords() {
        assertThat(BackupMonitoringStatusService.titleEn("NIGHTLY_DB")).isEqualTo("Backup alert: Nightly Database Backup");
        assertThat(BackupMonitoringStatusService.titleEn("NAS2_COPY")).isEqualTo("Backup alert: Copy to NAS2");
        assertThat(BackupMonitoringStatusService.titleVi("WAL_ARCHIVE")).isEqualTo("Cảnh báo sao lưu: Lưu trữ WAL");
        assertThat(BackupMonitoringStatusService.titleVi("RECORD_AWAITING_DECISION")).isEqualTo("Hồ sơ khôi phục đang chờ bạn quyết định");
    }
}
