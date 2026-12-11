package com.eqms.service.assistant;

import com.eqms.repository.RevisionPublishingMetadataRepository;
import com.eqms.service.DocumentService;
import com.eqms.service.FileStorageService;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Passages of the documents a person may read in the Knowledge Base: Effective, in their scope, from the published PDF, which is what the Knowledge Base
 * shows. Which documents those are is asked at every question, so a document taken out of a person's scope is not found again.
 */
@Component
public class AssistantDocuments {
    static final int MAX_PASSAGES = 6;
    static final int MAX_PASSAGE = 2500;
    /** How long one question spends on files not read before; the rest are read at the next ones. */
    private static final long READING_NANOS = Duration.ofSeconds(8).toNanos();
    /** A file that could not be read is left alone for this long, so that it does not take the time of the others at every question. */
    private static final Duration RETRY_AFTER = Duration.ofHours(1);
    private static final Set<String> COMMON = Set.of("the", "and", "for", "how", "what", "when", "who", "does", "with", "this", "that", "are", "can",
            "là", "của", "các", "cho", "và", "trong", "thế", "nào", "như", "được", "có", "không", "khi", "gì", "về", "theo", "tôi", "một", "những", "phải", "làm");
    private static final Logger log = LoggerFactory.getLogger(AssistantDocuments.class);

    /** path: where the document is opened in the Knowledge Base. */
    public record Source(String documentNumber, String title, int page, String path) {}

    public record Found(String block, List<Source> sources) {}

    private final DocumentService documents;
    private final RevisionPublishingMetadataRepository publishing;
    private final FileStorageService files;
    private final JdbcTemplate jdbc;
    private final Map<String, Instant> unreadablePaths = new ConcurrentHashMap<>();

    public AssistantDocuments(DocumentService documents, RevisionPublishingMetadataRepository publishing, FileStorageService files, JdbcTemplate jdbc) {
        this.documents = documents;
        this.publishing = publishing;
        this.files = files;
        this.jdbc = jdbc;
    }

    /** For the person of this request. Throws AccessDeniedException without the Knowledge Base permission. */
    public Found search(String question) {
        Map<UUID, DocumentService.KnowledgeEntry> visible = new LinkedHashMap<>();
        documents.visibleKnowledgeEntries().forEach(entry -> visible.put(entry.revision().getId(), entry));
        List<String> words = words(question);
        StringBuilder block = new StringBuilder("<<DOCUMENTS>>\n");
        List<Source> sources = new ArrayList<>();
        if (!visible.isEmpty() && !words.isEmpty()) {
            readNew(visible);
            UUID[] ids = visible.keySet().toArray(UUID[]::new);
            // the words are letters and digits only, so they can be joined into a query
            String query = String.join(" | ", words);
            jdbc.query(connection -> {
                var statement = connection.prepareStatement("SELECT p.revision_id, p.page, p.content FROM assistant_document_page p, to_tsquery('simple', ?) q "
                        + "WHERE p.revision_id = ANY (?) AND p.words @@ q ORDER BY ts_rank_cd(p.words, q, 1) DESC, p.revision_id, p.page LIMIT " + MAX_PASSAGES);
                statement.setString(1, query);
                statement.setArray(2, connection.createArrayOf("uuid", ids));
                return statement;
            }, rs -> {
                var document = visible.get(rs.getObject(1, UUID.class)).document();
                int page = rs.getInt(2);
                String content = rs.getString(3);
                block.append("--- ").append(document.getDocumentNumber()).append(" | ").append(document.getDocumentName()).append(" | page ").append(page).append('\n')
                        .append(content.length() > MAX_PASSAGE ? content.substring(0, MAX_PASSAGE) + "…" : content).append('\n');
                sources.add(new Source(document.getDocumentNumber(), document.getDocumentName(), page, "/documents/knowledge/preview/" + document.getId()));
            });
        }
        if (sources.isEmpty()) block.append("(nothing found)\n");
        return new Found(block.append("<<END OF DOCUMENTS>>").toString(), List.copyOf(sources));
    }

    /** Whether the person of this request may still read every one of these documents. */
    public boolean mayStillRead(List<String> documentNumbers) {
        try {
            Set<String> visible = documents.visibleKnowledgeEntries().stream().map(entry -> entry.document().getDocumentNumber()).collect(Collectors.toSet());
            return visible.containsAll(documentNumbers);
        } catch (org.springframework.security.access.AccessDeniedException none) {
            return false;
        }
    }

    static List<String> words(String question) {
        String text = Normalizer.normalize(question == null ? "" : question, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
        List<String> words = new ArrayList<>();
        for (String word : text.split("[^\\p{L}\\p{N}]+")) {
            if (word.length() > 1 && !COMMON.contains(word) && !words.contains(word) && words.size() < 20) words.add(word);
        }
        return words;
    }

    /** Reads the published files not read before, or published again since. A file that cannot be read is left out of the search and tried again later. */
    private void readNew(Map<UUID, DocumentService.KnowledgeEntry> visible) {
        Map<UUID, String> read = new HashMap<>();
        jdbc.query("SELECT DISTINCT revision_id, source FROM assistant_document_page", rs -> { read.put(rs.getObject(1, UUID.class), rs.getString(2)); });
        long until = System.nanoTime() + READING_NANOS;
        for (UUID revision : visible.keySet()) {
            if (System.nanoTime() > until) return;
            String path = publishing.findByRevision_Id(revision).map(m -> m.getPublishedPdfPath()).filter(p -> p != null && !p.isBlank()).orElse(null);
            if (path == null || path.equals(read.get(revision))) continue;
            Instant failed = unreadablePaths.get(path);
            if (failed != null && failed.plus(RETRY_AFTER).isAfter(Instant.now())) continue;
            try (PDDocument pdf = Loader.loadPDF(files.readFile(path))) {
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setSortByPosition(true);
                jdbc.update("DELETE FROM assistant_document_page WHERE revision_id=?", revision);
                for (int page = 1; page <= pdf.getNumberOfPages(); page++) {
                    stripper.setStartPage(page);
                    stripper.setEndPage(page);
                    String content = Normalizer.normalize(stripper.getText(pdf), Normalizer.Form.NFC).replace("\u0000", "").replace("<<", "< <").strip();
                    jdbc.update("INSERT INTO assistant_document_page(revision_id,page,source,content) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
                            revision, page, path, content);
                }
            } catch (IOException | RuntimeException unreadable) {
                // left out of the search; see RETRY_AFTER
                unreadablePaths.put(path, Instant.now());
                log.warn("The published file of revision {} could not be read for the assistant: {}", revision, unreadable.getClass().getSimpleName());
            }
        }
    }
}
