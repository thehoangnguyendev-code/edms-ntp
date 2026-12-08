package com.eqms.service.report;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * REPORT-PDF-PARTS-2026-12-07 (owner chose Q2-B): a result with more rows than one PDF may hold is written as several PDF files of at most that many rows, in one ZIP file,
 * so a run still has one file, one checksum and one retention. Every part says which part it is and which rows of how many it holds, and the row numbers go on across the parts:
 * a part read on its own cannot be taken for the whole report.
 */
public final class ReportPdfParts {
    private ReportPdfParts() { }

    /** One part: its rows (the header row first), the number before its first row, which part of how many, and the statement it carries. */
    public record Part(List<List<String>> rows, int rowOffset, int number, int of, String statement) { }

    @FunctionalInterface
    public interface Renderer {
        byte[] render(Part part) throws Exception;
    }

    public static List<Part> split(List<List<String>> rows, int rowsPerPart) {
        if (rowsPerPart < 1 || rows == null || rows.isEmpty()) throw new IllegalArgumentException("REPORT_FORMAT_ROW_LIMIT_EXCEEDED");
        List<String> header = rows.getFirst();
        int total = rows.size() - 1;
        int of = Math.max(1, (total + rowsPerPart - 1) / rowsPerPart);
        List<Part> parts = new ArrayList<>(of);
        for (int i = 0; i < of; i++) {
            int from = i * rowsPerPart;
            int to = Math.min(total, from + rowsPerPart);
            List<List<String>> slice = new ArrayList<>(to - from + 1);
            slice.add(header);
            slice.addAll(rows.subList(from + 1, to + 1));
            parts.add(new Part(slice, from, i + 1, of, "Part " + (i + 1) + " of " + of + ": rows " + (from + 1) + " to " + to + " of " + total + "."));
        }
        return parts;
    }

    /** The ZIP file of the parts, named {@code <baseName>-part-01-of-03.pdf}; it stops as soon as it would exceed {@code maxBytes}. */
    public static byte[] zip(List<List<String>> rows, int rowsPerPart, String baseName, long maxBytes, Renderer renderer) throws Exception {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            for (Part part : split(rows, rowsPerPart)) {
                zip.putNextEntry(new ZipEntry(String.format("%s-part-%02d-of-%02d.pdf", baseName, part.number(), part.of())));
                zip.write(renderer.render(part));
                zip.closeEntry();
                if (bytes.size() > maxBytes) throw new IllegalArgumentException("REPORT_ARTIFACT_LIMIT_EXCEEDED");
            }
        } catch (IOException unwritable) {
            throw new IllegalStateException("REPORT_GENERATION_FAILED", unwritable);
        }
        return bytes.toByteArray();
    }
}
