package com.eqms.service.training;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The compliance prints are read at inspections: what the screen shows must be on the paper in full. */
class TrainingPrintServiceTest {
    private final TrainingPrintService prints = new TrainingPrintService(null, null, null, null, null, null);

    private String textOf(List<String[]> body) throws Exception {
        byte[] pdf = prints.render("Training matrix completion", List.of("Position: QC Analyst"), List.of("No.", "Employee", "Open requirements", "Completed"), body, List.of(), 3);
        try (PDDocument document = Loader.loadPDF(pdf)) {
            // one line of text per space: a wrapped value reads the same as an unwrapped one
            return new PDFTextStripper().getText(document).replaceAll("\s+", " ");
        }
    }

    private static String requirements(int person, int count) {
        List<String> open = new ArrayList<>();
        for (int i = 1; i <= count; i++) open.add("SOP.%d.%03d [Required]".formatted(person, i));
        return String.join("; ", open);
    }

    @Test
    void longNamesAndLongListsArePrintedInFull() throws Exception {
        List<String[]> body = new ArrayList<>();
        for (int person = 1; person <= 12; person++)
            body.add(new String[]{String.valueOf(person), "Nguyễn Thị Phương Thảo Nguyên Hồng Hạnh (NTP.%04d)".formatted(person), requirements(person, 40), "0 / 40"});
        String text = textOf(body);

        assertFalse(text.contains("…"), "nothing is cut");
        for (int person = 1; person <= 12; person++) {
            assertTrue(text.contains("(NTP.%04d)".formatted(person)), "employee code of person " + person);
            for (int i = 1; i <= 40; i++) assertTrue(text.contains("SOP.%d.%03d".formatted(person, i)), "requirement " + i + " of person " + person);
        }
        assertTrue(text.contains("Page 2"));
        assertTrue(text.contains("Data fingerprint (SHA-256):"));
        assertFalse(text.matches(".*[0-9a-f]{8}-[0-9a-f]{4}-.*"), "no internal identifier on the paper");
    }

    @Test
    void aRowTallerThanAPageGoesOnToTheNextPage() throws Exception {
        String text = textOf(List.<String[]>of(new String[]{"1", "One Person", requirements(1, 900), "0 / 900"}));

        assertTrue(text.contains("SOP.1.001"));
        assertTrue(text.contains("SOP.1.900"));
        assertTrue(text.contains("Page 2"));
    }

    @Test
    void theFileNameSaysWhatWhoseAndWhen() {
        assertTrue(com.eqms.service.export.ExportFileNames.of("Training Matrix Completion", "Đảm bảo Chất lượng", "QC Analyst")
                .matches("Training-Matrix-Completion_Dam-bao-Chat-luong_QC-Analyst_\\d{8}_\\d{4}"));
        assertTrue(com.eqms.service.export.ExportFileNames.of("Training Gap List", "").matches("Training-Gap-List_\\d{8}_\\d{4}"), "no empty part");
    }
}
