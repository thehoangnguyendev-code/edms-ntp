package com.eqms.controller;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class TableExcelExportMfaTextTest {
    @Test void namesTheMethodsThatAreOn() {
        assertThat(TableExcelExportController.mfaText(true, false, false)).isEqualTo("Authenticator App");
        assertThat(TableExcelExportController.mfaText(false, true, false)).isEqualTo("Email");
        assertThat(TableExcelExportController.mfaText(true, true, false)).isEqualTo("Authenticator App; Email");
        assertThat(TableExcelExportController.mfaText(false, false, false)).isEqualTo("Not enabled");
    }

    @Test void saysWhenMfaIsRequiredButNotSetUp() {
        assertThat(TableExcelExportController.mfaText(false, true, true)).isEqualTo("Email (required, not set up)");
    }
}
