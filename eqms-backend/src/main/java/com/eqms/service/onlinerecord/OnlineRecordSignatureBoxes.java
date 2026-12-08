package com.eqms.service.onlinerecord;

import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFHeaderFooter;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTR;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The signature boxes of an online record in a Word file. A box is the text {@code {{SIGN:n}}} that the person who sets the record up puts where a signature belongs. When somebody
 * signs, the box is replaced in the file itself by the signature as every document of the system shows it (the text of the E-Sign Configuration); when the update is sent back or the
 * next update is opened, the signatures become boxes again, so that every version carries only its own signatures. The file holds nothing but what a reader sees: the text of every
 * signature is kept with the version (online_record_version_signatures.block), and that is how a signature is found again.
 */
public final class OnlineRecordSignatureBoxes {
    private static final Pattern BOX = Pattern.compile("\\{\\{SIGN:(\\d{1,2})}}");
    private OnlineRecordSignatureBoxes() {}

    public static String box(int number) {
        return "{{SIGN:" + number + "}}";
    }

    /** The text with every signature of {@code blocks} (box number to the text written for it) read as the box it came from; this is what versions are compared by. */
    public static String read(String text, java.util.Map<Integer, String> blocks) {
        String out = text == null ? "" : text;
        for (java.util.Map.Entry<Integer, String> block : blocks.entrySet()) if (block.getValue() != null && !block.getValue().isEmpty()) out = out.replace(block.getValue(), box(block.getKey()));
        return out;
    }

    /** The numbers of the boxes in the file, in the order they appear (a number may appear twice, which the caller refuses). */
    public static List<Integer> boxes(byte[] docx) throws IOException {
        List<Integer> out = new ArrayList<>();
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(docx))) {
            paragraphs(document, p -> {
                Matcher m = BOX.matcher(p.getText());
                while (m.find()) out.add(Integer.parseInt(m.group(1)));
            });
        }
        return out;
    }

    /** Every paragraph of the file that holds text a person reads, boxes taken out, whitespace made even: two files with the same list differ only in boxes and signatures. */
    public static List<String> textWithoutBoxes(byte[] docx, java.util.Map<Integer, String> blocks) throws IOException {
        List<String> out = new ArrayList<>();
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(docx))) {
            paragraphs(document, p -> {
                String text = BOX.matcher(read(p.getText(), blocks)).replaceAll("").replace(' ', ' ').replaceAll("\\s+", " ").strip();
                if (!text.isEmpty()) out.add(text);
            });
        }
        return out;
    }

    /** The box {@code number} becomes the signature {@code text} (lines separated by a line feed). Refused when the file has no such box. */
    public static byte[] sign(byte[] docx, int number, String text) throws IOException {
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(docx)); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            int[] found = {0};
            paragraphs(document, p -> found[0] += replace(p, BOX, m -> Integer.parseInt(m.group(1)) == number ? text : null));
            if (found[0] == 0) throw new IllegalStateException("The signature box was not found");
            document.write(out);
            return out.toByteArray();
        }
    }

    /** Every signature of {@code blocks} becomes the box it came from. */
    public static byte[] revert(byte[] docx, java.util.Map<Integer, String> blocks) throws IOException {
        if (blocks.isEmpty()) return docx;
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(docx)); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            int[] found = {0};
            for (java.util.Map.Entry<Integer, String> block : blocks.entrySet()) {
                Pattern text = Pattern.compile(Pattern.quote(block.getValue()));
                paragraphs(document, p -> found[0] += replace(p, text, m -> box(block.getKey())));
            }
            if (found[0] == 0) return docx;
            document.write(out);
            return out.toByteArray();
        }
    }

    /** Replaces the matches in a paragraph; a match may run over several runs. The first run takes the replacement, the others lose their part. Returns how many were replaced. */
    private static int replace(XWPFParagraph paragraph, Pattern pattern, java.util.function.Function<Matcher, String> with) {
        List<XWPFRun> runs = paragraph.getRuns();
        if (runs.isEmpty()) return 0;
        StringBuilder all = new StringBuilder();
        int[] starts = new int[runs.size()];
        for (int i = 0; i < runs.size(); i++) {
            starts[i] = all.length();
            all.append(runs.get(i).text());
        }
        List<int[]> spans = new ArrayList<>();
        List<String> texts = new ArrayList<>();
        Matcher m = pattern.matcher(all);
        while (m.find()) {
            String replacement = with.apply(m);
            if (replacement == null) continue;
            spans.add(new int[]{m.start(), m.end()});
            texts.add(replacement);
        }
        // from the last to the first, so that the offsets of the earlier ones stay true
        for (int k = spans.size() - 1; k >= 0; k--) {
            int s = spans.get(k)[0], e = spans.get(k)[1];
            int first = runAt(starts, s), last = runAt(starts, e - 1);
            String firstText = runs.get(first).text();
            String head = firstText.substring(0, s - starts[first]);
            if (first == last) {
                write(runs.get(first), head + texts.get(k) + firstText.substring(e - starts[first]));
            } else {
                String tail = runs.get(last).text().substring(e - starts[last]);
                write(runs.get(first), head + texts.get(k));
                for (int i = first + 1; i < last; i++) write(runs.get(i), "");
                write(runs.get(last), tail);
            }
        }
        return spans.size();
    }

    private static int runAt(int[] starts, int offset) {
        for (int i = starts.length - 1; i >= 0; i--) if (starts[i] <= offset) return i;
        return 0;
    }

    /** The text of a run replaced: tabs and line breaks are written as such. */
    private static void write(XWPFRun run, String text) {
        CTR ctr = run.getCTR();
        while (ctr.sizeOfTArray() > 0) ctr.removeT(0);
        while (ctr.sizeOfBrArray() > 0) ctr.removeBr(0);
        while (ctr.sizeOfTabArray() > 0) ctr.removeTab(0);
        StringBuilder piece = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c == '\n') {
                flush(run, piece);
                run.addBreak();
            } else if (c == '\t') {
                flush(run, piece);
                run.addTab();
            } else {
                piece.append(c);
            }
        }
        flush(run, piece);
    }

    private static void flush(XWPFRun run, StringBuilder piece) {
        if (piece.isEmpty()) return;
        run.setText(piece.toString(), run.getCTR().sizeOfTArray());
        piece.setLength(0);
    }

    /** The paragraphs of the body, of every table (cells inside cells too), and of the headers and footers. */
    private static void paragraphs(XWPFDocument document, Consumer<XWPFParagraph> each) {
        elements(document.getBodyElements(), each);
        for (XWPFHeaderFooter margin : document.getHeaderList()) elements(margin.getBodyElements(), each);
        for (XWPFHeaderFooter margin : document.getFooterList()) elements(margin.getBodyElements(), each);
    }

    private static void elements(List<IBodyElement> elements, Consumer<XWPFParagraph> each) {
        for (IBodyElement element : elements) {
            if (element instanceof XWPFParagraph paragraph) {
                each.accept(paragraph);
            } else if (element instanceof XWPFTable table) {
                for (XWPFTableRow row : table.getRows()) for (XWPFTableCell cell : row.getTableCells()) elements(cell.getBodyElements(), each);
            }
        }
    }
}
