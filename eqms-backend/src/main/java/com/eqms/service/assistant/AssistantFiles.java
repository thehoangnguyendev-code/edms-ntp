package com.eqms.service.assistant;

import com.eqms.service.ClamAvScanService;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xssf.extractor.XSSFExcelExtractor;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

/**
 * The files a person adds to a question. Only their words leave the server: the kind is checked against the first bytes, every file is scanned like
 * other uploads, and what is read is cut to a length. The file itself is not kept.
 */
@Component
public class AssistantFiles {
    /** Images and files of one question, counted together. */
    public static final int MAX_ATTACHMENTS = 20;
    static final int MAX_BYTES = 5 * 1024 * 1024;
    static final int MAX_TEXT = 20_000;
    static final int MAX_ALL_TEXT = 100_000;
    private static final int MAX_PAGES = 50;
    private static final int MAX_NAME = 200;
    private static final String KINDS = "Only PDF, Word (.docx), Excel (.xlsx), text and CSV files are accepted";

    /** data: base64. */
    public record Upload(String name, String data) {}

    /** size: of the file in bytes. text: what was read from it. */
    public record Read(String name, String mediaType, int size, String text) {}

    private final ClamAvScanService scanner;

    public AssistantFiles(ClamAvScanService scanner) {
        this.scanner = scanner;
    }

    /** Refuses a question with more images and files than one may carry. */
    public static void checkCount(int images, int files) {
        if (images + files > MAX_ATTACHMENTS) {
            throw new IllegalArgumentException("No more than " + MAX_ATTACHMENTS + " images and files may be added to a question");
        }
    }

    public List<Read> accept(List<Upload> uploads) {
        if (uploads == null || uploads.isEmpty()) return List.of();
        checkCount(0, uploads.size());
        List<Read> read = new ArrayList<>();
        int room = MAX_ALL_TEXT;
        for (Upload upload : uploads) {
            // every file gets its share of what is left, so that the first ones do not take all of it
            int share = Math.min(MAX_TEXT, room / (uploads.size() - read.size()));
            Read one = read(upload, share);
            // the "cut here" note is not one of the words
            room -= Math.min(one.text().length(), share);
            read.add(one);
        }
        return read;
    }

    private Read read(Upload upload, int room) {
        String name = plain(upload == null ? null : upload.name());
        String base64 = upload == null ? null : upload.data();
        if (base64 == null || base64.isBlank()) throw new IllegalArgumentException("The file could not be read");
        // the length is checked before decoding, so an oversized text is not turned into bytes first
        if (base64.length() > MAX_BYTES / 3 * 4 + 8) throw new IllegalArgumentException("The file is larger than 5 MB");
        byte[] data;
        try {
            data = Base64.getDecoder().decode(base64);
        } catch (IllegalArgumentException invalid) {
            throw new IllegalArgumentException("The file could not be read");
        }
        if (data.length > MAX_BYTES) throw new IllegalArgumentException("The file is larger than 5 MB");
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type = switch (extension) {
            case "pdf" -> "application/pdf";
            case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            case "txt" -> "text/plain";
            case "csv" -> "text/csv";
            default -> throw new IllegalArgumentException(KINDS);
        };
        if (!scanner.scan(data).clean()) throw new IllegalArgumentException("The file was refused by the virus scan");
        String words = words(extension, data).strip();
        if (words.isEmpty()) words = "(no words could be read from this file)";
        else if (words.length() > room) words = words.substring(0, room) + "\n(cut here: the file is longer)";
        return new Read(name, type, data.length, words);
    }

    private static String words(String extension, byte[] data) {
        try {
            return switch (extension) {
                case "pdf" -> {
                    try (var document = Loader.loadPDF(data)) {
                        var stripper = new PDFTextStripper();
                        stripper.setEndPage(MAX_PAGES);
                        yield stripper.getText(document);
                    }
                }
                case "docx" -> {
                    try (var extractor = new XWPFWordExtractor(new XWPFDocument(new ByteArrayInputStream(data)))) {
                        yield extractor.getText();
                    }
                }
                case "xlsx" -> {
                    try (var extractor = new XSSFExcelExtractor(new XSSFWorkbook(new ByteArrayInputStream(data)))) {
                        yield extractor.getText();
                    }
                }
                default -> {
                    String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(data)).toString();
                    // a NUL byte: not text, whatever the name says
                    if (text.indexOf('\0') >= 0) throw new CharacterCodingException();
                    yield text;
                }
            };
        } catch (CharacterCodingException binary) {
            throw new IllegalArgumentException(KINDS);
        } catch (IOException broken) {
            throw new IllegalArgumentException("The file could not be read");
        } catch (RuntimeException broken) {
            throw new IllegalArgumentException("The file could not be read");
        }
    }

    /** The file's own name: no folder, no line breaks, nothing that could close the block it is written in. */
    private static String plain(String name) {
        String last = name == null ? "" : name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        String clean = last.replaceAll("[\\p{Cntrl}<>]", "").strip();
        if (clean.isEmpty()) clean = "file";
        return clean.length() <= MAX_NAME ? clean : clean.substring(clean.length() - MAX_NAME);
    }
}
