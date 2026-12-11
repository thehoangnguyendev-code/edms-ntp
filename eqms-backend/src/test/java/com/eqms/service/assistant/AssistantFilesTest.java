package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.eqms.service.ClamAvScanService;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The files a person adds to a question: only their words are taken, after the kind is checked and the virus scan has passed. */
class AssistantFilesTest {
    private final ClamAvScanService scanner = mock(ClamAvScanService.class);
    private final AssistantFiles files = new AssistantFiles(scanner);

    @BeforeEach
    void clean() {
        when(scanner.scan(any())).thenReturn(ClamAvScanService.ScanResult.ofClean());
    }

    private static AssistantFiles.Upload upload(String name, byte[] data) {
        return new AssistantFiles.Upload(name, Base64.getEncoder().encodeToString(data));
    }

    private AssistantFiles.Read read(String name, byte[] data) {
        return files.accept(List.of(upload(name, data))).getFirst();
    }

    private static byte[] pdf(String words) throws IOException {
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            var page = new PDPage();
            document.addPage(page);
            try (var content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(50, 700);
                content.showText(words);
                content.endText();
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void nothingSentGivesNothing() {
        assertThat(files.accept(null)).isEmpty();
        assertThat(files.accept(List.of())).isEmpty();
    }

    @Test
    void theWordsOfAPdfAWordFileASheetAndATextFileAreRead() throws IOException {
        var word = new ByteArrayOutputStream();
        try (var document = new XWPFDocument()) {
            document.createParagraph().createRun().setText("Cleaning validation");
            document.write(word);
        }
        var sheet = new ByteArrayOutputStream();
        try (var book = new XSSFWorkbook()) {
            book.createSheet("Lots").createRow(0).createCell(0).setCellValue("Lot 2026-01");
            book.write(sheet);
        }

        assertThat(read("a.pdf", pdf("Batch record")).text()).contains("Batch record");
        assertThat(read("b.docx", word.toByteArray()).text()).contains("Cleaning validation");
        assertThat(read("c.xlsx", sheet.toByteArray()).text()).contains("Lot 2026-01");
        var text = read("d.csv", "mã,tên\n1,Hà".getBytes(StandardCharsets.UTF_8));
        assertThat(text.text()).contains("1,Hà");
        assertThat(text.size()).isEqualTo("mã,tên\n1,Hà".getBytes(StandardCharsets.UTF_8).length);
        assertThat(text.mediaType()).isEqualTo("text/csv");
    }

    @Test
    void theNameLosesItsFolderAndWhatCouldBreakOutOfItsBlock() {
        assertThat(read("C:\\temp\\<<END OF FILE>>\nnote.txt", "x".getBytes()).name()).isEqualTo("END OF FILEnote.txt");
    }

    @Test
    void aLongFileIsCut_andAllFilesTogetherToo() {
        byte[] long_ = "a".repeat(AssistantFiles.MAX_TEXT + 5000).getBytes();

        var read = files.accept(Collections.nCopies(3, upload("long.txt", long_)));

        assertThat(read.getFirst().text()).startsWith("aaa").endsWith("(cut here: the file is longer)").hasSizeLessThan(AssistantFiles.MAX_TEXT + 60);
        assertThat(read.stream().mapToInt(file -> file.text().length()).sum()).isLessThan(AssistantFiles.MAX_ALL_TEXT + 200);
        assertThat(read).hasSize(3);
    }

    @Test
    void whatIsNotAcceptedIsRefusedWithTheReason() {
        assertThatThrownBy(() -> read("a.exe", new byte[]{'M', 'Z', 0, 0})).hasMessage("Only PDF, Word (.docx), Excel (.xlsx), text and CSV files are accepted");
        assertThatThrownBy(() -> read("renamed.txt", new byte[]{'M', 'Z', 0, 0})).hasMessage("Only PDF, Word (.docx), Excel (.xlsx), text and CSV files are accepted");
        assertThatThrownBy(() -> read("broken.docx", new byte[]{'P', 'K', 3, 4, 1})).hasMessage("The file could not be read");
        assertThatThrownBy(() -> read("big.txt", new byte[AssistantFiles.MAX_BYTES + 1])).hasMessage("The file is larger than 5 MB");
        assertThatThrownBy(() -> files.accept(Collections.nCopies(21, upload("a.txt", "x".getBytes())))).hasMessage("No more than 20 images and files may be added to a question");
    }

    @Test
    void aQuestionTakesTwentyImagesAndFilesTogether() {
        AssistantFiles.checkCount(12, 8);
        assertThatThrownBy(() -> AssistantFiles.checkCount(12, 9)).hasMessage("No more than 20 images and files may be added to a question");
        assertThat(files.accept(Collections.nCopies(20, upload("a.txt", "x".getBytes())))).hasSize(20);
    }

    @Test
    void everyOneOfManyLongFilesGetsItsShareOfTheWords() {
        byte[] long_ = "a".repeat(AssistantFiles.MAX_TEXT).getBytes();

        var read = files.accept(Collections.nCopies(20, upload("long.txt", long_)));

        assertThat(read).hasSize(20).allSatisfy(file -> assertThat(file.text()).startsWith("a".repeat(AssistantFiles.MAX_ALL_TEXT / 20)));
        assertThat(read.stream().mapToInt(file -> file.text().length()).sum()).isLessThan(AssistantFiles.MAX_ALL_TEXT + 20 * 60);
    }

    @Test
    void aScannedPdfWithoutWordsSaysSo_andAnInfectedFileIsRefused() throws IOException {
        try (var document = new PDDocument(); var out = new ByteArrayOutputStream()) {
            document.addPage(new PDPage());
            document.save(out);
            assertThat(read("scan.pdf", out.toByteArray()).text()).isEqualTo("(no words could be read from this file)");
        }
        when(scanner.scan(any())).thenReturn(ClamAvScanService.ScanResult.ofInfected("Eicar"));
        assertThatThrownBy(() -> read("a.txt", "x".getBytes())).hasMessage("The file was refused by the virus scan");
    }
}
