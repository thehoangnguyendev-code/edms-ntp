package com.eqms.service.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A conversation as a Markdown, Word or PDF file. It is given the turns as the person may see them now (AssistantHistoryService.turns), so it holds nothing
 * the screen would not show. It is a copy for the person's own use, not a controlled record.
 */
@Component
public class AssistantExport {
    public record File(String fileName, String mediaType, byte[] data) {}

    private enum Kind { TITLE, WHO, BODY, NOTE }
    private record Line(Kind kind, String text) {}

    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter SHOWN = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss").withZone(ZONE);
    private static final DateTimeFormatter IN_NAME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH-mm").withZone(ZONE);
    private static final Pattern NAME = Pattern.compile("\\[\\[(.+?)]]");
    private static final int MAX_NAMES = 500;
    private static final int MAX_NAME = 300;
    /** The sentences the panel shows where there is no answer. */
    private static final Map<String, String> NO_ANSWER = Map.of(
            "OUT_OF_SCOPE", "I only answer questions about using this system.",
            "NOT_ALLOWED", "You do not have permission to see this information.",
            "NOT_CONFIGURED", "The assistant is not set up yet. An administrator adds an AI provider and its API key in the configuration, under Integrations.",
            "LIMIT_REACHED", "You have reached today’s number of questions. Ask again tomorrow.",
            "AI_FAILED", "The AI service did not answer. Try again.");

    public File write(String title, List<AssistantHistoryService.Turn> turns, String format, Map<String, String> names, Instant now) {
        String kind = format == null ? "" : format;
        if (!kind.equals("MD") && !kind.equals("DOCX") && !kind.equals("PDF")) throw new IllegalArgumentException("ASSISTANT_EXPORT_FORMAT");
        Map<String, String> words = new LinkedHashMap<>();
        if (names != null) {
            names.entrySet().stream().limit(MAX_NAMES).filter(e -> e.getValue() != null && e.getValue().length() <= MAX_NAME).forEach(e -> words.put(e.getKey(), e.getValue()));
        }
        String heading = title == null || title.isBlank() ? "Assistant" : title;
        List<Line> lines = lines(heading, turns, words, kind.equals("MD"), now);
        String safe = heading.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").replaceAll("\\s+", " ").strip();
        if (safe.length() > 40) safe = safe.substring(0, 40).strip();
        String file = "Assistant - " + safe + " - " + IN_NAME.format(now) + "." + kind.toLowerCase(java.util.Locale.ROOT);
        return switch (kind) {
            case "MD" -> new File(file, "text/markdown;charset=UTF-8", markdown(lines));
            case "DOCX" -> new File(file, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx(lines));
            default -> new File(file, "application/pdf", pdf(lines));
        };
    }

    /** marks: whether **bold** stays, as Markdown keeps it. */
    private static List<Line> lines(String title, List<AssistantHistoryService.Turn> turns, Map<String, String> words, boolean marks, Instant now) {
        List<Line> lines = new ArrayList<>();
        lines.add(new Line(Kind.TITLE, title));
        lines.add(new Line(Kind.NOTE, word(words, "Exported") + " " + SHOWN.format(now)));
        for (AssistantHistoryService.Turn turn : turns) {
            lines.add(new Line(Kind.WHO, word(words, "You") + " · " + SHOWN.format(turn.createdAt())));
            turn.question().lines().forEach(line -> lines.add(new Line(Kind.BODY, line)));
            if (turn.screenTitle() != null) lines.add(new Line(Kind.NOTE, word(words, "Screen") + ": " + turn.screenTitle()));
            List<String> files = turn.attachments().stream().map(a -> a.name() == null ? word(words, "Image") : a.name()).toList();
            if (!files.isEmpty()) lines.add(new Line(Kind.NOTE, word(words, "Attachments") + ": " + String.join(", ", files)));
            lines.add(new Line(Kind.WHO, word(words, "Assistant")));
            answer(lines, turn.answer(), words, marks);
        }
        return lines;
    }

    private static void answer(List<Line> lines, JsonNode answer, Map<String, String> words, boolean marks) {
        String status = answer.path("status").asText();
        if (!"OK".equals(status)) {
            lines.add(new Line(Kind.BODY, word(words, NO_ANSWER.getOrDefault(status, "The assistant could not answer. Try again."))));
            return;
        }
        named(answer.path("text").asText(""), words, marks).lines().forEach(line -> lines.add(new Line(Kind.BODY, line)));
        if (answer.hasNonNull("subject")) lines.add(new Line(Kind.BODY, answer.path("subject").asText()));
        for (JsonNode item : answer.path("items")) {
            String permission = item.hasNonNull("permissionName") ? item.path("permissionName").asText() : item.path("permissionCode").asText();
            lines.add(new Line(Kind.BODY, "- " + readable(item.path("actionCode").asText()) + " · " + readable(item.path("objectType").asText()) + " — " + permission));
            for (JsonNode place : item.path("places")) {
                List<String> screen = new ArrayList<>();
                place.path("screen").forEach(name -> screen.add(word(words, name.asText())));
                lines.add(new Line(Kind.NOTE, String.join(" › ", screen) + " — " + word(words, place.path("button").asText())));
            }
        }
        Map<String, TreeSet<Integer>> pages = new LinkedHashMap<>();
        Map<String, String> titles = new LinkedHashMap<>();
        for (JsonNode source : answer.path("sources")) {
            String number = source.path("documentNumber").asText();
            pages.computeIfAbsent(number, key -> new TreeSet<>()).add(source.path("page").asInt());
            titles.put(number, source.path("title").asText());
        }
        if (!pages.isEmpty()) {
            lines.add(new Line(Kind.NOTE, word(words, "Sources") + ":"));
            pages.forEach((number, on) -> lines.add(new Line(Kind.NOTE, "- " + number + " " + titles.get(number) + " (" + word(words, "page") + " "
                    + String.join(", ", on.stream().map(String::valueOf).toList()) + ")")));
        }
        List<String> looked = new ArrayList<>();
        answer.path("lookups").forEach(name -> looked.add(word(words, name.asText())));
        if (!looked.isEmpty()) lines.add(new Line(Kind.NOTE, word(words, "Screens read") + ": " + String.join(", ", looked)));
    }

    private static String word(Map<String, String> words, String english) {
        return words.getOrDefault(english, english);
    }

    /** The names between double brackets in the words of the screen; the bold marks kept or taken away. */
    private static String named(String text, Map<String, String> words, boolean marks) {
        Matcher name = NAME.matcher(text);
        String done = name.replaceAll(found -> Matcher.quoteReplacement(marks ? "**" + word(words, found.group(1)) + "**" : word(words, found.group(1))));
        return marks ? done : done.replace("**", "");
    }

    private static String readable(String code) {
        StringBuilder out = new StringBuilder();
        for (String part : code.toLowerCase(java.util.Locale.ROOT).split("_")) {
            if (!part.isEmpty()) out.append(out.isEmpty() ? "" : " ").append(Character.toUpperCase(part.charAt(0))).append(part.substring(1));
        }
        return out.toString();
    }

    private static byte[] markdown(List<Line> lines) {
        StringBuilder out = new StringBuilder();
        for (Line line : lines) {
            switch (line.kind()) {
                case TITLE -> out.append("# ").append(line.text()).append("\n\n");
                case WHO -> out.append("\n### ").append(line.text()).append("\n\n");
                case BODY -> out.append(line.text()).append(line.text().isBlank() ? "\n" : "  \n");
                case NOTE -> out.append("_").append(line.text()).append("_  \n");
            }
        }
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] docx(List<Line> lines) {
        try (XWPFDocument document = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (Line line : lines) {
                var paragraph = document.createParagraph();
                paragraph.setSpacingBefore(line.kind() == Kind.WHO ? 200 : 0);
                paragraph.setSpacingAfter(40);
                XWPFRun run = paragraph.createRun();
                run.setFontFamily("Times New Roman");
                run.setFontSize(line.kind() == Kind.TITLE ? 16 : line.kind() == Kind.NOTE ? 9 : 11);
                run.setBold(line.kind() == Kind.TITLE || line.kind() == Kind.WHO);
                if (line.kind() == Kind.NOTE) run.setColor("64748B");
                run.setText(line.text());
            }
            document.write(out);
            return out.toByteArray();
        } catch (IOException broken) {
            throw new UncheckedIOException(broken);
        }
    }

    private static byte[] pdf(List<Line> lines) {
        float margin = 56;
        PDRectangle size = PDRectangle.A4;
        float width = size.getWidth() - 2 * margin;
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDFont regular = font(document, "/fonts/NotoSans-Regular.ttf");
            PDFont bold = font(document, "/fonts/NotoSans-Bold.ttf");
            PDPageContentStream content = null;
            float y = 0;
            for (Line line : lines) {
                PDFont font = line.kind() == Kind.TITLE || line.kind() == Kind.WHO ? bold : regular;
                float points = line.kind() == Kind.TITLE ? 14 : line.kind() == Kind.NOTE ? 8.5f : 10.5f;
                if (line.kind() == Kind.WHO) y -= 8;
                for (String row : wrap(printable(font, line.text()), font, points, width)) {
                    if (content == null || y - points * 1.45f < margin) {
                        if (content != null) content.close();
                        PDPage page = new PDPage(size);
                        document.addPage(page);
                        content = new PDPageContentStream(document, page);
                        y = size.getHeight() - margin;
                    }
                    y -= points * 1.45f;
                    content.beginText();
                    content.setFont(font, points);
                    content.newLineAtOffset(margin, y);
                    content.showText(row);
                    content.endText();
                }
            }
            if (content != null) content.close();
            document.save(out);
            return out.toByteArray();
        } catch (IOException broken) {
            throw new UncheckedIOException(broken);
        }
    }

    private static PDFont font(PDDocument document, String resource) throws IOException {
        try (InputStream stream = AssistantExport.class.getResourceAsStream(resource)) {
            if (stream == null) throw new IOException("Font not found " + resource);
            return PDType0Font.load(document, stream);
        }
    }

    /** A character the font cannot draw (an emoji) is left as a question mark, so it does not stop the whole file. */
    private static String printable(PDFont font, String text) {
        StringBuilder out = new StringBuilder();
        text.replace('\t', ' ').codePoints().forEach(point -> {
            String one = new String(Character.toChars(point));
            try {
                font.encode(one);
                out.append(one);
            } catch (IOException | IllegalArgumentException missing) {
                out.append('?');
            }
        });
        return out.toString();
    }

    private static List<String> wrap(String text, PDFont font, float points, float width) throws IOException {
        List<String> rows = new ArrayList<>();
        StringBuilder row = new StringBuilder();
        for (String word : text.split(" ", -1)) {
            String next = row.isEmpty() ? word : row + " " + word;
            if (font.getStringWidth(next) / 1000 * points <= width) {
                row.setLength(0);
                row.append(next);
                continue;
            }
            if (!row.isEmpty()) rows.add(row.toString());
            row.setLength(0);
            // a word longer than the line is cut
            for (int i = 0; i < word.length(); i++) {
                if (!row.isEmpty() && font.getStringWidth(row.toString() + word.charAt(i)) / 1000 * points > width) {
                    rows.add(row.toString());
                    row.setLength(0);
                }
                row.append(word.charAt(i));
            }
        }
        rows.add(row.toString());
        return rows;
    }
}
