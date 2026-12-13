package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;

/** A person's conversation as a file: the words that were on the screen, in Markdown, Word or PDF. */
class AssistantExportTest {
    private static final Instant ASKED = Instant.parse("2026-12-13T03:04:05Z");
    private static final Instant NOW = Instant.parse("2026-12-13T10:30:00Z");
    private final AssistantExport export = new AssistantExport();
    private final Map<String, String> names = Map.of("All Revisions", "Tất cả Phiên bản", "You", "Bạn", "Sources", "Nguồn");

    private static List<AssistantHistoryService.Turn> turns() throws Exception {
        var answer = new ObjectMapper().readTree("""
                {"status":"OK","kind":"CATALOGUE","text":"Mở [[All Revisions]] rồi **rà soát** — xong ✅. %s",
                 "items":[],"sources":[{"documentNumber":"SOP.0001","title":"Quy trình","page":2,"path":"/x"},{"documentNumber":"SOP.0001","title":"Quy trình","page":1,"path":"/x"}],
                 "lookups":["All Revisions"]}""".formatted("dài ".repeat(400)));
        var refused = new ObjectMapper().readTree("{\"status\":\"NOT_ALLOWED\",\"items\":[]}");
        return List.of(
                new AssistantHistoryService.Turn(1, "Làm sao để rà soát?", answer, List.of(new AssistantHistoryService.Attachment(9, "FILE", "lô.csv", 3)), "Màn A", ASKED, null),
                new AssistantHistoryService.Turn(2, "secret", refused, List.of(), null, ASKED, null));
    }

    @Test
    void markdownHoldsTheQuestionsTheAnswersAndTheSources_withTheNamesOfTheScreen() throws Exception {
        var file = export.write("Rà soát: tài liệu / APD?", turns(), "MD", names, NOW);
        String text = new String(file.data(), StandardCharsets.UTF_8);

        assertThat(file.fileName()).isEqualTo("Assistant - Rà soát tài liệu APD - 2026-12-13 17-30.md");
        assertThat(text).contains("# Rà soát: tài liệu / APD?", "### Bạn · 13/12/2026 10:04:05", "Làm sao để rà soát?", "Mở **Tất cả Phiên bản** rồi **rà soát**",
                "SOP.0001 Quy trình (page 1, 2)", "lô.csv", "Màn A", "You do not have permission to see this information.");
        assertThat(text).doesNotContain("[[", "/x");
    }

    @Test
    void wordAndPdfHoldTheSameWords() throws Exception {
        var docx = export.write("t", turns(), "DOCX", names, NOW);
        try (var extractor = new XWPFWordExtractor(new XWPFDocument(new ByteArrayInputStream(docx.data())))) {
            assertThat(extractor.getText()).contains("Làm sao để rà soát?", "Mở Tất cả Phiên bản rồi rà soát", "SOP.0001").doesNotContain("**", "[[");
        }
        var pdf = export.write("t", turns(), "PDF", names, NOW);
        try (var document = Loader.loadPDF(pdf.data())) {
            // a character the font does not have does not stop the file, and a long line is folded onto further lines
            assertThat(new PDFTextStripper().getText(document)).contains("Làm sao để rà soát?", "Tất cả Phiên bản", "SOP.0001");
            assertThat(document.getNumberOfPages()).isGreaterThanOrEqualTo(1);
        }
        assertThat(pdf.fileName()).endsWith(".pdf");
        assertThat(pdf.mediaType()).isEqualTo("application/pdf");
    }

    @Test
    void anUnknownFormatIsRefused() {
        assertThatThrownBy(() -> export.write("t", List.of(), "EXE", Map.of(), NOW)).hasMessage("ASSISTANT_EXPORT_FORMAT");
    }
}
