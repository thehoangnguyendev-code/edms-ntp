package com.eqms.service.onlinerecord;

import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** DEC-DOC-2026-12-06-06: the boxes of a Word file are found, signed in the file, and made boxes again. */
class OnlineRecordSignatureBoxesTest {
    private static byte[] file(boolean split) throws IOException {
        try (XWPFDocument d = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            d.createParagraph().createRun().setText("List of systems");
            XWPFTable t = d.createTable(2, 3);
            String[] heads = {"Prepared by", "Reviewed by", "Approved by"};
            for (int i = 0; i < 3; i++) {
                t.getRow(0).getCell(i).setText(heads[i]);
                XWPFParagraph p = t.getRow(1).getCell(i).getParagraphs().getFirst();
                if (split && i == 1) {
                    // a word processor may cut the text of a box into several runs
                    for (String part : new String[]{"{{SI", "GN:", "2}}"}) p.createRun().setText(part);
                } else {
                    p.createRun().setText("{{SIGN:" + (i + 1) + "}}");
                }
            }
            d.write(out);
            return out.toByteArray();
        }
    }

    private static String text(byte[] bytes) throws IOException {
        try (XWPFDocument d = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            return d.getTables().getFirst().getRow(1).getCell(1).getText();
        }
    }

    private static final String SIGNATURE = "Nguyen The Hoang\nElectronically reviewed\n06/12/2026 10:15 (UTC+07)";

    private static String cell(byte[] bytes, int column) throws IOException {
        try (XWPFDocument d = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            return d.getTables().getFirst().getRow(1).getCell(column).getText();
        }
    }

    @Test
    void theBoxesAreFoundInOrderEvenWhenTheirTextIsCutIntoRuns() throws IOException {
        assertThat(OnlineRecordSignatureBoxes.boxes(file(false))).containsExactly(1, 2, 3);
        assertThat(OnlineRecordSignatureBoxes.boxes(file(true))).containsExactly(1, 2, 3);
    }

    @Test
    void aBoxBecomesTheSignatureAsTheSystemWritesItAndNothingElseIsLeftInTheFile() throws IOException {
        for (boolean split : new boolean[]{false, true}) {
            byte[] signed = OnlineRecordSignatureBoxes.sign(file(split), 2, SIGNATURE);
            assertThat(cell(signed, 1)).isEqualTo(SIGNATURE).doesNotContain("SIGN");
            assertThat(OnlineRecordSignatureBoxes.boxes(signed)).containsExactly(1, 3);
            assertThat(OnlineRecordSignatureBoxes.textWithoutBoxes(signed, Map.of(2, SIGNATURE))).isEqualTo(OnlineRecordSignatureBoxes.textWithoutBoxes(file(split), Map.of()));
        }
    }

    @Test
    void textAroundTheBoxStays() throws IOException {
        try (XWPFDocument d = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            d.createParagraph().createRun().setText("Prepared: {{SIGN:1}} on site");
            d.write(out);
            byte[] signed = OnlineRecordSignatureBoxes.sign(out.toByteArray(), 1, SIGNATURE);
            try (XWPFDocument back = new XWPFDocument(new ByteArrayInputStream(signed))) {
                assertThat(back.getParagraphs().getFirst().getText()).isEqualTo("Prepared: " + SIGNATURE + " on site");
            }
            try (XWPFDocument back = new XWPFDocument(new ByteArrayInputStream(OnlineRecordSignatureBoxes.revert(signed, Map.of(1, SIGNATURE))))) {
                assertThat(back.getParagraphs().getFirst().getText()).isEqualTo("Prepared: {{SIGN:1}} on site");
            }
        }
    }

    @Test
    void sendingBackMakesTheSignaturesBoxesAgain() throws IOException {
        String second = "DCO Test 1" + "\n" + "Electronically signed" + "\n" + "06/12/2026 10:20 (UTC+07)";
        byte[] signed = OnlineRecordSignatureBoxes.sign(OnlineRecordSignatureBoxes.sign(file(true), 1, SIGNATURE), 2, second);
        byte[] back = OnlineRecordSignatureBoxes.revert(signed, Map.of(1, SIGNATURE, 2, second));
        assertThat(OnlineRecordSignatureBoxes.boxes(back)).containsExactly(1, 2, 3);
        assertThat(cell(back, 1)).isEqualTo("{{SIGN:2}}");
    }

    @Test
    void aBoxThatIsNotInTheFileCannotBeSigned() throws IOException {
        assertThatThrownBy(() -> OnlineRecordSignatureBoxes.sign(file(false), 7, SIGNATURE)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void aSignatureIsReadAsTheBoxItCameFromWhenVersionsAreCompared() {
        assertThat(OnlineRecordSignatureBoxes.read("before " + SIGNATURE + " after", Map.of(3, SIGNATURE))).isEqualTo("before {{SIGN:3}} after");
        assertThat(OnlineRecordSignatureBoxes.read("no signature here", Map.of(3, SIGNATURE))).isEqualTo("no signature here");
    }

    @Test
    void textTypedNextToTheBoxesIsSeenAsAChangeOfTheContent() throws IOException {
        try (XWPFDocument d = new XWPFDocument(new ByteArrayInputStream(file(false))); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            d.createParagraph().createRun().setText("Typed by mistake");
            d.write(out);
            assertThat(OnlineRecordSignatureBoxes.textWithoutBoxes(out.toByteArray(), Map.of())).isNotEqualTo(OnlineRecordSignatureBoxes.textWithoutBoxes(file(false), Map.of()));
        }
    }
}
