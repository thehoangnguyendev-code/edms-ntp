package com.eqms.service.onlinerecord;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFHeaderFooter;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What an update added, changed and removed, read from the text of the two files (paragraphs, table rows, header and footer of Word; rows of every sheet of Excel).
 *
 * Writing into something that was empty is an addition; changing or removing something that held text is not. Formatting, pictures and drawn text boxes are not compared:
 * they stay to be looked at in the file.
 */
public final class OnlineRecordChanges {
    private OnlineRecordChanges() {}

    public static final String ADDED = "ADDED", MODIFIED = "MODIFIED", REMOVED = "REMOVED";

    /** column is the heading of the table column (or the cell letter in Excel); empty for a paragraph. */
    public record Field(String column, String before, String after) {}

    /** key identifies this very change, so that a reason is never carried to a change made after it was read. */
    public record Change(String key, String kind, String place, int table, int row, List<Field> fields, String reason) {
        Change withReason(String text) {
            return new Change(key, kind, place, table, row, fields, text);
        }

        boolean touchesExisting() {
            return !ADDED.equals(kind);
        }
    }

    /** A line of the file: a paragraph is one cell, a table row several. */
    private record Line(List<String> cells) {
        boolean empty() {
            return cells.stream().allMatch(String::isEmpty);
        }
    }

    /** A block is the body text, a header, a table or a sheet; place is PARAGRAPH, TABLE or SHEET:name. */
    private record Block(String place, int number, List<String> headings, List<Line> lines) {}

    public static List<Change> between(byte[] before, byte[] after, String extension) throws IOException {
        return between(before, after, extension, Map.of());
    }

    /** {@code signatures}: the text written for each signature of the versions compared (box number to text); a signature is read as the box it came from, so that signing is no change of the content. */
    public static List<Change> between(byte[] before, byte[] after, String extension, Map<Integer, String> signatures) throws IOException {
        List<Block> old = "xlsx".equals(extension) ? sheets(before) : word(before, signatures);
        List<Block> now = "xlsx".equals(extension) ? sheets(after) : word(after, signatures);
        Map<String, Block> byName = new LinkedHashMap<>();
        for (Block block : old) byName.put(block.place() + "#" + block.number(), block);
        List<Change> out = new ArrayList<>();
        for (Block block : now) {
            Block previous = byName.remove(block.place() + "#" + block.number());
            compare(previous == null ? List.of() : previous.lines(), block.lines(), block, out);
        }
        for (Block gone : byName.values()) compare(gone.lines(), List.of(), gone, out);
        return out;
    }

    private static void compare(List<Line> old, List<Line> now, Block block, List<Change> out) {
        // longest common run of unchanged lines; what lies between two of them is paired line by line
        int n = old.size(), m = now.size();
        int[][] common = new int[n + 1][m + 1];
        for (int i = n - 1; i >= 0; i--)
            for (int j = m - 1; j >= 0; j--)
                common[i][j] = old.get(i).equals(now.get(j)) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
        int i = 0, j = 0;
        List<Integer> gone = new ArrayList<>(), came = new ArrayList<>();
        while (i < n || j < m) {
            if (i < n && j < m && old.get(i).equals(now.get(j))) {
                pair(old, now, gone, came, block, out);
                i++;
                j++;
            } else if (j >= m || (i < n && common[i + 1][j] >= common[i][j + 1])) {
                gone.add(i++);
            } else {
                came.add(j++);
            }
        }
        pair(old, now, gone, came, block, out);
    }

    private static void pair(List<Line> old, List<Line> now, List<Integer> gone, List<Integer> came, Block block, List<Change> out) {
        int next = 0;
        for (int o : gone) {
            int match = -1;
            for (int k = next; k < came.size(); k++) {
                if (alike(old.get(o), now.get(came.get(k)))) {
                    match = k;
                    break;
                }
            }
            if (match < 0) {
                if (!old.get(o).empty()) add(out, REMOVED, block, o + 1, fields(block, old.get(o), null));
                continue;
            }
            for (; next < match; next++) added(now, came.get(next), block, out);
            int c = came.get(match);
            next = match + 1;
            List<Field> fields = fields(block, old.get(o), now.get(c));
            if (fields.isEmpty()) continue;
            boolean onlyFilled = fields.stream().allMatch(f -> f.before().isEmpty());
            add(out, onlyFilled ? ADDED : MODIFIED, block, c + 1, fields);
        }
        for (; next < came.size(); next++) added(now, came.get(next), block, out);
        gone.clear();
        came.clear();
    }

    private static void added(List<Line> now, int index, Block block, List<Change> out) {
        if (!now.get(index).empty()) add(out, ADDED, block, index + 1, fields(block, null, now.get(index)));
    }

    /** The same line, edited: an empty line being filled, the same first cell, or at least half of the filled cells kept; for a paragraph, half of its words. */
    private static boolean alike(Line a, Line b) {
        if (a.empty() || b.empty()) return true;
        if (a.cells().size() > 1) {
            if (!a.cells().getFirst().isEmpty() && a.cells().getFirst().equals(b.cells().getFirst())) return true;
            long filled = a.cells().stream().filter(s -> !s.isEmpty()).count(), kept = 0;
            for (int i = 0; i < Math.min(a.cells().size(), b.cells().size()); i++)
                if (!a.cells().get(i).isEmpty() && a.cells().get(i).equals(b.cells().get(i))) kept++;
            return kept * 2 >= filled;
        }
        List<String> words = new ArrayList<>(List.of(b.cells().getFirst().split("\\s+")));
        String[] mine = a.cells().getFirst().split("\\s+");
        long kept = java.util.Arrays.stream(mine).filter(words::remove).count();
        return kept * 2 >= mine.length;
    }

    private static List<Field> fields(Block block, Line old, Line now) {
        int size = Math.max(old == null ? 0 : old.cells().size(), now == null ? 0 : now.cells().size());
        List<Field> out = new ArrayList<>();
        for (int i = 0; i < size; i++) {
            String before = old == null || i >= old.cells().size() ? "" : old.cells().get(i);
            String after = now == null || i >= now.cells().size() ? "" : now.cells().get(i);
            if (before.equals(after)) continue;
            out.add(new Field(i < block.headings().size() ? block.headings().get(i) : "", before, after));
        }
        return out;
    }

    private static void add(List<Change> out, String kind, Block block, int row, List<Field> fields) {
        if (fields.isEmpty()) return;
        String identity = out.size() + "|" + kind + "|" + block.place() + "|" + block.number() + "|" + row + "|" + fields;
        try {
            String key = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(identity.getBytes(StandardCharsets.UTF_8))).substring(0, 16);
            out.add(new Change(key, kind, block.place(), block.number(), row, fields, null));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static List<Block> word(byte[] bytes, Map<Integer, String> signatures) throws IOException {
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            List<Block> blocks = new ArrayList<>();
            List<Line> text = new ArrayList<>();
            int tables = 0;
            for (IBodyElement element : document.getBodyElements()) {
                if (element instanceof XWPFParagraph paragraph) {
                    paragraph(paragraph, text, signatures);
                } else if (element instanceof XWPFTable table) {
                    List<Line> rows = new ArrayList<>();
                    for (XWPFTableRow row : table.getRows()) rows.add(new Line(row.getTableCells().stream().map(c -> clean(OnlineRecordSignatureBoxes.read(c.getText(), signatures))).toList()));
                    blocks.add(new Block("TABLE", ++tables, rows.isEmpty() ? List.of() : rows.getFirst().cells(), rows));
                }
            }
            List<XWPFHeaderFooter> margins = new ArrayList<>(document.getHeaderList());
            margins.addAll(document.getFooterList());
            List<Line> outside = new ArrayList<>();
            for (XWPFHeaderFooter margin : margins) {
                margin.getParagraphs().forEach(p -> paragraph(p, outside, signatures));
                margin.getTables().forEach(t -> t.getRows().forEach(r -> r.getTableCells().forEach(c -> {
                    if (!clean(OnlineRecordSignatureBoxes.read(c.getText(), signatures)).isEmpty()) outside.add(new Line(List.of(clean(OnlineRecordSignatureBoxes.read(c.getText(), signatures)))));
                })));
            }
            blocks.add(new Block("PARAGRAPH", 0, List.of(), text));
            blocks.add(new Block("HEADER_FOOTER", 0, List.of(), outside));
            return blocks;
        }
    }

    private static void paragraph(XWPFParagraph paragraph, List<Line> into, Map<Integer, String> signatures) {
        String value = clean(OnlineRecordSignatureBoxes.read(paragraph.getText(), signatures));
        if (!value.isEmpty()) into.add(new Line(List.of(value)));
    }

    private static List<Block> sheets(byte[] bytes) throws IOException {
        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            DataFormatter format = new DataFormatter(java.util.Locale.ROOT);
            format.setUseCachedValuesForFormulaCells(true);
            List<Block> blocks = new ArrayList<>();
            for (Sheet sheet : workbook) {
                int width = 0;
                for (Row row : sheet) width = Math.max(width, row.getLastCellNum());
                List<String> letters = new ArrayList<>();
                for (int c = 0; c < width; c++) letters.add(org.apache.poi.ss.util.CellReference.convertNumToColString(c));
                List<Line> lines = new ArrayList<>();
                for (int r = 0; r <= sheet.getLastRowNum(); r++) {
                    Row row = sheet.getRow(r);
                    List<String> cells = new ArrayList<>();
                    for (int c = 0; c < width; c++) {
                        Cell cell = row == null ? null : row.getCell(c);
                        cells.add(cell == null ? "" : clean(format.formatCellValue(cell)));
                    }
                    // trailing empty cells carry nothing, and the width of a sheet changes as it is filled
                    while (!cells.isEmpty() && cells.getLast().isEmpty()) cells.removeLast();
                    lines.add(new Line(cells));
                }
                blocks.add(new Block("SHEET:" + sheet.getSheetName(), 0, letters, lines));
            }
            return blocks;
        }
    }

    private static String clean(String value) {
        return value == null ? "" : value.replace(' ', ' ').strip();
    }
}
