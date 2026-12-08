package com.eqms.service.report;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** REPORT-PDF-PARTS-2026-12-07: no row is lost or repeated across the parts, the numbering goes on, and each part says which it is. */
class ReportPdfPartsTest {
    private static List<List<String>> rows(int n) {
        List<List<String>> rows = new ArrayList<>();
        rows.add(List.of("Name"));
        for (int i = 1; i <= n; i++) rows.add(List.of("row" + i));
        return rows;
    }

    @Test
    void everyRowIsInExactlyOnePartInOrder() {
        var parts = ReportPdfParts.split(rows(25), 10);
        assertEquals(3, parts.size());
        List<String> seen = new ArrayList<>();
        for (var part : parts) {
            assertEquals(List.of("Name"), part.rows().getFirst());
            part.rows().stream().skip(1).forEach(row -> seen.add(row.getFirst()));
        }
        assertEquals(rows(25).stream().skip(1).map(List::getFirst).toList(), seen);
        assertEquals(List.of(0, 10, 20), parts.stream().map(ReportPdfParts.Part::rowOffset).toList());
        assertEquals("Part 3 of 3: rows 21 to 25 of 25.", parts.getLast().statement());
    }

    @Test
    void anExactMultipleHasNoEmptyPart() {
        assertEquals(2, ReportPdfParts.split(rows(20), 10).size());
    }

    @Test
    void theNumberColumnGoesOnAcrossParts() {
        var second = ReportPdfParts.split(rows(25), 10).get(1);
        var numbered = ReportPresentationRenderer.withRowNumbers(second.rows(), second.rowOffset());
        assertEquals("No.", numbered.getFirst().getFirst());
        assertEquals("11", numbered.get(1).getFirst());
        assertEquals("20", numbered.getLast().getFirst());
    }

    @Test
    void theZipHoldsOneNamedPdfPerPartAndRefusesAFileTooLarge() throws Exception {
        byte[] zip = ReportPdfParts.zip(rows(25), 10, "RPT.0001-RUN-000001", 1_000_000, part -> new byte[] {1, 2, 3});
        List<String> names = new ArrayList<>();
        try (var in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (var entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) names.add(entry.getName());
        }
        assertEquals(List.of("RPT.0001-RUN-000001-part-01-of-03.pdf", "RPT.0001-RUN-000001-part-02-of-03.pdf", "RPT.0001-RUN-000001-part-03-of-03.pdf"), names);
        var tooBig = assertThrows(IllegalArgumentException.class, () -> ReportPdfParts.zip(rows(25), 10, "x", 10, part -> new byte[5000]));
        assertEquals("REPORT_ARTIFACT_LIMIT_EXCEEDED", tooBig.getMessage());
    }
}
