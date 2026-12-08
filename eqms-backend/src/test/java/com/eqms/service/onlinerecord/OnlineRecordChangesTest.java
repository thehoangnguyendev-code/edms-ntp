package com.eqms.service.onlinerecord;

import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** DEC-DOC-2026-12-06-02: what counts as added, changed and removed. */
class OnlineRecordChangesTest {
    private static final String[] HEAD = {"Code", "Name", "Class"};
    private static final String[] A = {"CS-001", "LIMS", "5"}, B = {"CS-002", "ERP", "4"}, C = {"CS-003", "BMS", "3"}, BLANK = {"", "", ""};

    private static byte[] word(String note, String[]... rows) throws IOException {
        try (XWPFDocument document = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            document.createParagraph().createRun().setText(note);
            XWPFTable table = document.createTable(rows.length + 1, 3);
            for (int r = 0; r <= rows.length; r++)
                for (int c = 0; c < 3; c++) table.getRow(r).getCell(c).setText(r == 0 ? HEAD[c] : rows[r - 1][c]);
            document.write(out);
            return out.toByteArray();
        }
    }

    private static List<OnlineRecordChanges.Change> diff(byte[] before, byte[] after) throws IOException {
        return OnlineRecordChanges.between(before, after, "docx");
    }

    @Test
    void aNewRowAndAFilledBlankRowAreAdditions() throws IOException {
        assertThat(diff(word("List", A), word("List", A, C))).singleElement().satisfies(c -> assertThat(c.kind()).isEqualTo("ADDED"));
        assertThat(diff(word("List", A, BLANK, BLANK), word("List", A, C, BLANK))).singleElement().satisfies(c -> {
            assertThat(c.kind()).isEqualTo("ADDED");
            assertThat(c.row()).isEqualTo(3);
        });
    }

    @Test
    void fillingAnEmptyCellIsAnAdditionButChangingAValueIsAModification() throws IOException {
        assertThat(diff(word("List", new String[]{"CS-001", "LIMS", ""}), word("List", A))).extracting(OnlineRecordChanges.Change::kind).containsExactly("ADDED");
        List<OnlineRecordChanges.Change> changed = diff(word("List", A, B), word("List", A, new String[]{"CS-002", "ERP", "5"}));
        assertThat(changed).singleElement().satisfies(c -> {
            assertThat(c.kind()).isEqualTo("MODIFIED");
            assertThat(c.fields()).containsExactly(new OnlineRecordChanges.Field("Class", "4", "5"));
        });
    }

    @Test
    void aDeletedRowIsReportedAlsoWhenAnotherOneIsAdded() throws IOException {
        assertThat(diff(word("List", A, B), word("List", B))).extracting(OnlineRecordChanges.Change::kind).containsExactly("REMOVED");
        assertThat(diff(word("List", A, B), word("List", B, C))).extracting(OnlineRecordChanges.Change::kind).containsExactly("REMOVED", "ADDED");
        // a cleared row holds nothing any more: what was in it is reported
        assertThat(diff(word("List", A, B), word("List", A, BLANK))).extracting(OnlineRecordChanges.Change::kind).containsExactly("MODIFIED");
    }

    @Test
    void textOutsideTablesIsComparedAndNothingIsReportedWhenNothingChanged() throws IOException {
        assertThat(diff(word("Updated by the unit", A), word("Updated by the department", A))).extracting(OnlineRecordChanges.Change::kind).containsExactly("MODIFIED");
        assertThat(diff(word("List", A), word("List", A))).isEmpty();
    }

    @Test
    void theKeyBelongsToTheExactChange() throws IOException {
        String first = diff(word("List", A), word("List", new String[]{"CS-001", "LIMS", "4"})).getFirst().key();
        String other = diff(word("List", A), word("List", new String[]{"CS-001", "LIMS", "3"})).getFirst().key();
        assertThat(first).isNotEqualTo(other);
    }

    @Test
    void excelRowsAreComparedTheSameWay() throws IOException {
        byte[] before = excel(A), after = excel(new String[]{"CS-001", "LIMS", "4"}, C);
        assertThat(OnlineRecordChanges.between(before, after, "xlsx")).extracting(OnlineRecordChanges.Change::kind).containsExactly("MODIFIED", "ADDED");
    }

    private static byte[] excel(String[]... rows) throws IOException {
        try (XSSFWorkbook book = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            var sheet = book.createSheet("List");
            for (int r = 0; r < rows.length; r++) {
                var row = sheet.createRow(r);
                for (int c = 0; c < rows[r].length; c++) row.createCell(c).setCellValue(rows[r][c]);
            }
            book.write(out);
            return out.toByteArray();
        }
    }
}
