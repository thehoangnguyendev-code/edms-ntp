package com.eqms.service.assistant;

import com.eqms.dto.user.PageResponse;
import com.eqms.dto.user.PaginationResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.ai.AiProviderClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * The conversations a person keeps with the assistant. Every read and change is limited to the person's own. An answer is stored as it was given; when it
 * is read again, what the person may no longer see (another person's actions, a profile, the names of profiles) is taken out.
 */
@Service
public class AssistantHistoryService {
    static final int TITLE_LENGTH = 80;
    static final int MAX_TURNS = 200;

    public record Conversation(UUID id, String title, Instant updatedAt, boolean pinned) {}
    /** What went with a question: an IMAGE that can be looked at again, or a FILE of which only the name is kept. */
    public record Attachment(long id, String kind, String name, int size) {}

    public record Turn(long id, String question, JsonNode answer, List<Attachment> attachments, String screenTitle, Instant createdAt, String rating) {}
    /** An answer somebody rated, as the administrator of the assistant reads it. */
    public record Rated(long id, String person, String question, String answer, String rating, String reason, String comment, Instant ratedAt) {}
    private static final Set<String> RATINGS = Set.of("UP", "DOWN");
    private static final Set<String> REASONS = Set.of("WRONG_SCREEN", "WRONG_STEPS", "INCOMPLETE", "NOT_UNDERSTOOD", "OTHER");
    private static final int MAX_COMMENT = 500;
    public record Recorded(UUID conversationId, long messageId) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final PermissionEvaluationService permissions;
    private final AssistantDocuments documents;

    public AssistantHistoryService(JdbcTemplate jdbc, ObjectMapper mapper, PermissionEvaluationService permissions, AssistantDocuments documents) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.permissions = permissions;
        this.documents = documents;
    }

    /** Refuses a conversation that is not the person's, without saying whether it exists. */
    @Transactional(readOnly = true)
    public void requireOwn(UserAccount user, UUID conversationId) {
        requireUse(user);
        if (jdbc.queryForList("SELECT 1 FROM assistant_conversation WHERE id=? AND user_id=?", Integer.class, conversationId, user.getId()).isEmpty()) {
            throw new EntityNotFoundException("Conversation not found");
        }
    }

    @Transactional
    public Recorded record(UserAccount user, UUID conversationId, String question, AssistantService.Answer answer, List<AiProviderClient.Image> images,
                           List<AssistantFiles.Read> files, String screenTitle) {
        return record(user, conversationId, question, answer, images, files, screenTitle, null);
    }

    /** replaceFrom: the person edited an earlier question; its turn and the later ones give way to this one. */
    @Transactional
    public Recorded record(UserAccount user, UUID conversationId, String question, AssistantService.Answer answer, List<AiProviderClient.Image> images,
                           List<AssistantFiles.Read> files, String screenTitle, Long replaceFrom) {
        String text = question == null ? "" : question.trim();
        UUID id = conversationId;
        String named = !text.isEmpty() ? text : screenTitle != null ? screenTitle : files.isEmpty() ? text : files.getFirst().name();
        String title = named.length() <= TITLE_LENGTH ? named : named.substring(0, TITLE_LENGTH - 1) + "…";
        if (id == null) {
            requireUse(user);
            id = UUID.randomUUID();
            jdbc.update("INSERT INTO assistant_conversation(id,user_id,title) VALUES (?,?,?)", id, user.getId(), title);
        } else {
            requireOwn(user, id);
            jdbc.update("UPDATE assistant_conversation SET updated_at=clock_timestamp() WHERE id=?", id);
            if (replaceFrom != null) {
                jdbc.update("DELETE FROM assistant_message WHERE conversation_id=? AND id>=?", id, replaceFrom);
                // the conversation is named after its first question: an edit of that one renames it
                jdbc.update("UPDATE assistant_conversation SET title=? WHERE id=? AND NOT renamed AND NOT EXISTS (SELECT 1 FROM assistant_message WHERE conversation_id=?)", title, id, id);
            }
        }
        try {
            Long message = jdbc.queryForObject("INSERT INTO assistant_message(conversation_id,question,answer,screen_title) VALUES (?,?,CAST(? AS jsonb),?) RETURNING id",
                    Long.class, id, text, mapper.writeValueAsString(answer), screenTitle);
            for (AiProviderClient.Image image : images) {
                jdbc.update("INSERT INTO assistant_attachment(message_id,kind,media_type,size,data) VALUES (?,'IMAGE',?,?,?)",
                        message, image.mediaType(), image.data().length, image.data());
            }
            for (AssistantFiles.Read file : files) {
                jdbc.update("INSERT INTO assistant_attachment(message_id,kind,name,media_type,size) VALUES (?,'FILE',?,?,?)",
                        message, file.name(), file.mediaType(), file.size());
            }
            return new Recorded(id, message);
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("The answer could not be written");
        }
    }

    @Transactional(readOnly = true)
    public PageResponse<Conversation> page(UserAccount user, String search, int page, int limit) {
        return page(user, search, page, limit, false);
    }

    /** latest: by time alone, for the conversation that opens with the assistant; otherwise the pinned ones stand first. */
    @Transactional(readOnly = true)
    public PageResponse<Conversation> page(UserAccount user, String search, int page, int limit, boolean latest) {
        requireUse(user);
        int size = Math.min(Math.max(limit, 1), 50);
        int number = Math.max(page, 1);
        String like = "%" + (search == null ? "" : search.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")) + "%";
        long total = jdbc.queryForObject("SELECT count(*) FROM assistant_conversation WHERE user_id=? AND title ILIKE ?", Long.class, user.getId(), like);
        List<Conversation> rows = jdbc.query("SELECT id,title,updated_at,pinned_at IS NOT NULL AS pinned FROM assistant_conversation WHERE user_id=? AND title ILIKE ? ORDER BY "
                        + (latest ? "" : "(pinned_at IS NULL), ") + "updated_at DESC, id LIMIT ? OFFSET ?",
                AssistantHistoryService::conversation, user.getId(), like, size, (long) (number - 1) * size);
        return new PageResponse<>(rows, new PaginationResponse(number, size, total, (int) Math.ceil(total / (double) size)));
    }

    private static Conversation conversation(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Conversation(rs.getObject("id", UUID.class), rs.getString("title"), rs.getTimestamp("updated_at").toInstant(), rs.getBoolean("pinned"));
    }

    @Transactional(readOnly = true)
    public Conversation get(UserAccount user, UUID conversationId) {
        requireOwn(user, conversationId);
        return jdbc.queryForObject("SELECT id,title,updated_at,pinned_at IS NOT NULL AS pinned FROM assistant_conversation WHERE id=?",
                AssistantHistoryService::conversation, conversationId);
    }

    /** Renames or pins a conversation of the person's own; what is null stays as it is. Neither moves it in time. */
    @Transactional
    public void update(UserAccount user, UUID conversationId, String title, Boolean pinned) {
        requireOwn(user, conversationId);
        if (title != null) {
            String name = title.strip();
            if (name.isEmpty() || name.length() > TITLE_LENGTH) throw new IllegalArgumentException("ASSISTANT_TITLE_INVALID");
            jdbc.update("UPDATE assistant_conversation SET title=?, renamed=true WHERE id=?", name, conversationId);
        }
        if (pinned != null) {
            jdbc.update("UPDATE assistant_conversation SET pinned_at=CASE WHEN ? THEN coalesce(pinned_at, clock_timestamp()) END WHERE id=?", pinned, conversationId);
        }
    }

    /** The newest turns of a conversation, oldest first. */
    @Transactional(readOnly = true)
    public List<Turn> turns(UserAccount user, UUID conversationId) {
        requireOwn(user, conversationId);
        Map<Long, List<Attachment>> attached = new HashMap<>();
        jdbc.query("SELECT a.message_id,a.id,a.kind,a.name,a.size FROM assistant_attachment a JOIN assistant_message m ON m.id=a.message_id "
                        + "WHERE m.conversation_id=? ORDER BY a.id", rs -> {
            attached.computeIfAbsent(rs.getLong(1), key -> new java.util.ArrayList<>()).add(new Attachment(rs.getLong(2), rs.getString(3), rs.getString(4), rs.getInt(5)));
        }, conversationId);
        return jdbc.query("SELECT id,question,answer::text AS answer,screen_title,created_at,rating FROM "
                        + "(SELECT * FROM assistant_message WHERE conversation_id=? ORDER BY id DESC LIMIT " + MAX_TURNS + ") newest ORDER BY id",
                (rs, i) -> new Turn(rs.getLong("id"), rs.getString("question"), visible(user, rs.getString("answer")), attached.getOrDefault(rs.getLong("id"), List.of()), rs.getString("screen_title"),
                        rs.getTimestamp("created_at").toInstant(), rs.getString("rating")), conversationId);
    }

    /** An image of the person's own question. */
    @Transactional(readOnly = true)
    public AiProviderClient.Image image(UserAccount user, long attachmentId) {
        requireUse(user);
        return jdbc.query("SELECT a.media_type,a.data FROM assistant_attachment a JOIN assistant_message m ON m.id=a.message_id "
                        + "JOIN assistant_conversation c ON c.id=m.conversation_id WHERE a.id=? AND c.user_id=? AND a.kind='IMAGE'",
                (rs, i) -> new AiProviderClient.Image(rs.getString(1), rs.getBytes(2)), attachmentId, user.getId())
                .stream().findFirst().orElseThrow(() -> new EntityNotFoundException("Image not found"));
    }

    /** The person's own answer is rated, or the rating is taken back (rating null). */
    @Transactional
    public void rate(UserAccount user, long messageId, String rating, String reason, String comment) {
        requireUse(user);
        if (rating != null && !RATINGS.contains(rating)) throw new IllegalArgumentException("ASSISTANT_RATING_UNKNOWN");
        String why = "DOWN".equals(rating) && reason != null && !reason.isBlank() ? reason : null;
        if (why != null && !REASONS.contains(why)) throw new IllegalArgumentException("ASSISTANT_RATING_UNKNOWN");
        String words = rating == null || comment == null || comment.isBlank() ? null : comment.strip();
        if (words != null && words.length() > MAX_COMMENT) throw new IllegalArgumentException("ASSISTANT_COMMENT_TOO_LONG");
        int changed = jdbc.update("UPDATE assistant_message m SET rating=?, rating_reason=?, rating_comment=?, rated_at=CASE WHEN ?::text IS NULL THEN NULL ELSE clock_timestamp() END "
                        + "FROM assistant_conversation c WHERE c.id=m.conversation_id AND m.id=? AND c.user_id=?",
                rating, why, words, rating, messageId, user.getId());
        if (changed == 0) throw new EntityNotFoundException("Answer not found");
    }

    /** The rated answers of everybody, newest first. The caller checks who may read them. */
    @Transactional(readOnly = true)
    public PageResponse<Rated> rated(String rating, int page, int limit) {
        int size = Math.min(Math.max(limit, 1), 50);
        int number = Math.max(page, 1);
        String only = rating != null && RATINGS.contains(rating) ? rating : null;
        String where = "FROM assistant_message m JOIN assistant_conversation c ON c.id=m.conversation_id JOIN app_users u ON u.id=c.user_id "
                + "WHERE m.rating IS NOT NULL AND (?::text IS NULL OR m.rating=?)";
        long total = jdbc.queryForObject("SELECT count(*) " + where, Long.class, only, only);
        // an answer written from data was written with the asker's permissions, not the reader's
        List<Rated> rows = jdbc.query("SELECT m.id,u.full_name,m.question,CASE WHEN jsonb_array_length(coalesce(m.answer->'lookups','[]'::jsonb))>0 "
                        + "THEN '(Written from data of the system that the person asking may see; not shown here.)' ELSE m.answer->>'text' END,m.rating,m.rating_reason,m.rating_comment,m.rated_at " + where
                        + " ORDER BY m.rated_at DESC, m.id DESC LIMIT ? OFFSET ?",
                (rs, i) -> new Rated(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7),
                        rs.getTimestamp(8).toInstant()), only, only, size, (long) (number - 1) * size);
        return new PageResponse<>(rows, new PaginationResponse(number, size, total, (int) Math.ceil(total / (double) size)));
    }

    @Transactional
    public void delete(UserAccount user, UUID conversationId) {
        requireOwn(user, conversationId);
        jdbc.update("DELETE FROM assistant_conversation WHERE id=?", conversationId);
    }

    /** Stands for what a person may do: an answer from data of the system is shown again only while this is the same. */
    static String accessKey(Set<String> permissionCodes) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(String.join("\n", new TreeSet<>(permissionCodes)).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 12);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static final int REMEMBERED_TURNS = 6;
    static final int REMEMBERED_LENGTH = 2000;

    /** The turns the AI service answered, oldest first: what it is told of the conversation. The conversation must be the person's own. */
    @Transactional(readOnly = true)
    public List<AiProviderClient.Exchange> recent(UserAccount user, UUID conversationId) {
        return recent(user, conversationId, null);
    }

    /** The same, only what came before an edited question. */
    @Transactional(readOnly = true)
    public List<AiProviderClient.Exchange> recent(UserAccount user, UUID conversationId, Long before) {
        requireOwn(user, conversationId);
        record Stored(String question, String answer) {}
        List<Stored> turns = jdbc.query("SELECT question, answer::text FROM assistant_message "
                        + "WHERE conversation_id=? AND id<? AND answer->>'status'='OK' AND answer->>'text' IS NOT NULL ORDER BY id DESC LIMIT " + REMEMBERED_TURNS,
                (rs, i) -> new Stored(rs.getString(1), rs.getString(2)), conversationId, before == null ? Long.MAX_VALUE : before);
        // what the person may no longer see is not sent to the AI service either
        return turns.reversed().stream().flatMap(turn -> {
            JsonNode answer = visible(user, turn.answer());
            if (!"OK".equals(answer.path("status").asText())) return java.util.stream.Stream.empty();
            return java.util.stream.Stream.of(new AiProviderClient.Exchange(turn.question().isBlank() ? "(no words, an attachment or a screen)" : turn.question(),
                    shortened(answer.path("text").asText())));
        }).toList();
    }

    /** A long answer is not sent back whole with every later question. */
    private static String shortened(String text) {
        return text.length() <= REMEMBERED_LENGTH ? text : text.substring(0, REMEMBERED_LENGTH) + "…";
    }

    private JsonNode visible(UserAccount user, String stored) {
        try {
            ObjectNode answer = (ObjectNode) mapper.readTree(stored);
            boolean mayNameProfiles = permissions.hasPermission(user, "security.access_profiles.view");
            String kind = answer.path("kind").asText("");
            boolean aboutSomeoneElse = "PERSON".equals(kind) && !answer.path("subject").asText("").equalsIgnoreCase(user.getUsername());
            // an answer written from documents is not shown again once one of them is out of the person's reach
            List<String> from = new java.util.ArrayList<>();
            answer.path("sources").forEach(source -> from.add(source.path("documentNumber").asText()));
            // an answer written from data of the system is not shown again once what the person may do has changed
            boolean changed = !answer.path("lookups").isEmpty() && !accessKey(permissions.getPermissionCodes(user)).equals(answer.path("access").asText());
            if (changed || !from.isEmpty() && !documents.mayStillRead(from)) {
                answer.put("status", "NOT_ALLOWED");
                answer.remove("text");
                answer.remove("sources");
                answer.remove("lookups");
                answer.remove("followUps");
                answer.putArray("items");
            }
            if (("PROFILE".equals(kind) && !mayNameProfiles) || (aboutSomeoneElse && !permissions.hasPermission(user, "settings.user.view"))) {
                answer.put("status", "NOT_ALLOWED");
                answer.putArray("items");
            } else if (!mayNameProfiles && answer.get("items") instanceof ArrayNode items) {
                items.forEach(item -> ((ObjectNode) item).putArray("grantingProfiles"));
            }
            return answer;
        } catch (JsonProcessingException broken) {
            throw new IllegalStateException("A stored answer could not be read");
        }
    }

    private void requireUse(UserAccount user) {
        if (user == null || user.getId() == null || !permissions.hasPermission(user, AssistantService.PERMISSION_USE)) {
            throw new AccessDeniedException("Assistant permission required");
        }
    }
}
