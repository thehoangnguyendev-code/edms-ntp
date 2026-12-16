package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Small data-access helpers shared by the Training services: the activity row, the business events, and the audit entry that goes with a change. */
@Component
public class TrainingStore {
    public static final String OBJECT_ACTIVITY = "TRAINING_ACTIVITY";

    private final JdbcTemplate jdbc;
    private final AuditTrailService audit;
    private final ObjectMapper json = new ObjectMapper();

    /** The audit service, for the services of Training that write an entry for a record that is not an activity (a revision). */
    public AuditTrailService auditService() {
        return audit;
    }

    public TrainingStore(JdbcTemplate jdbc, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    public Optional<Map<String, Object>> activity(UUID id) {
        List<Map<String, Object>> rows = jdbc.queryForList("select a.*, training_activity_topics(a.id) as training_topics from training_activities a where id=?", id);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    /** The row is locked until the end of the transaction: used before a status change. */
    public Optional<Map<String, Object>> activityForUpdate(UUID id) {
        List<Map<String, Object>> rows = jdbc.queryForList("select a.*, training_activity_topics(a.id) as training_topics from training_activities a where id=? for update", id);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    public Optional<Map<String, Object>> byRevision(UUID revisionId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select a.*, training_activity_topics(a.id) as training_topics from training_activities a where revision_id=? and parent_activity_id is null and status <> 'CANCELLED'", revisionId);
        if (rows.isEmpty()) {
            // A revision of a related document shares the Training Number (and the activity) of the document it goes with: the link is on the revision.
            rows = jdbc.queryForList("""
                select a.*, training_activity_topics(a.id) as training_topics from training_activities a join document_revisions r on r.training_activity_id = a.id
                 where r.id = ? and a.parent_activity_id is null and a.status <> 'CANCELLED'
                """, revisionId);
        }
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    /** The activity of a new document that is waiting for its first revision. */
    public Optional<Map<String, Object>> pendingByDocument(UUID documentId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select a.*, training_activity_topics(a.id) as training_topics from training_activities a where document_id=? and revision_id is null and parent_activity_id is null and status <> 'CANCELLED'", documentId);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    public void event(String objectType, UUID objectId, UUID activityId, String type, Map<String, Object> payload, UUID actorId) {
        String body;
        try {
            body = payload == null ? null : json.writeValueAsString(payload);
        } catch (JsonProcessingException invalid) {
            body = null;
        }
        jdbc.update("insert into training_events(id, object_type, object_id, activity_id, event_type, payload, actor_user_id) values (?,?,?,?,?,cast(? as jsonb),?)",
                UUID.randomUUID(), objectType, objectId, activityId, type, body, actorId);
    }

    /** One Audit Trail entry about a training requirement (the requirement is the object; its number is the entity code). */
    public void auditRequirement(UserAccount actor, String requestNo, UUID requirementId, String action, String from, String to, String comment) {
        // The one thing done through here moves a line to another month: the two values are months, not statuses.
        audit.logAs(actor, "TRAINING_REQUIREMENT", requestNo, requirementId, action, null, null, comment,
                java.util.List.of(change("Planned Month", com.eqms.util.DateTimeFormatUtils.displayMonth(from), com.eqms.util.DateTimeFormatUtils.displayMonth(to))));
    }

    /** An Audit Trail entry about an activity that the system made by itself (a background step with no signed-in person): the actor is "System". */
    public void auditActivityBySystem(Map<String, Object> activity, String action, String from, String to, String comment) {
        audit.logSystem(OBJECT_ACTIVITY, String.valueOf(activity.get("training_number")), (UUID) activity.get("id"), action, from, to, comment);
    }

    /** One Audit Trail entry about an activity; the entity id is never empty (the Audit Trail refuses an entry without it). */
    public void auditActivity(UserAccount actor, Map<String, Object> activity, String action, String from, String to, String comment) {
        audit.logAs(actor, OBJECT_ACTIVITY, String.valueOf(activity.get("training_number")), (UUID) activity.get("id"), action, from, to, comment);
    }

    /** One field change of an Audit Trail entry; a null side is a value that was not there. */
    public static com.eqms.dto.audittrail.AuditTrailChangeResponse change(String field, Object before, Object after) {
        return new com.eqms.dto.audittrail.AuditTrailChangeResponse(field, before == null ? null : String.valueOf(before), after == null ? null : String.valueOf(after));
    }

    /** The result of a training in the words of the form APD.0009 (SOP.0003): Qualified or Not qualified. */
    public static String resultWords(String result) {
        if ("PASSED".equals(result)) return "Qualified";
        if ("FAILED".equals(result)) return "Not qualified";
        return words(result);
    }

    /** A code in words for the Audit Trail (CONTENT_APPROVE -> "Content Approve"). */
    public static String words(String code) {
        if (code == null || code.isBlank()) return code;
        StringBuilder out = new StringBuilder();
        for (String part : code.toLowerCase(java.util.Locale.ROOT).split("[_ ]+")) {
            if (part.isEmpty()) continue;
            if (out.length() > 0) out.append(' ');
            out.append(Character.toUpperCase(part.charAt(0))).append(part.substring(1));
        }
        return out.toString();
    }

    /** The same, with the field-level changes the Audit Trail shows (before and after). Only what really changed is written (see realChanges). */
    public void auditActivity(UserAccount actor, Map<String, Object> activity, String action, String from, String to, String comment, java.util.List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes) {
        audit.logAs(actor, OBJECT_ACTIVITY, String.valueOf(activity.get("training_number")), (UUID) activity.get("id"), action, from, to, comment, realChanges(changes));
    }

    /** The changes of an Audit Trail entry without the lines that say nothing: empty on both sides, or the same value before and after. */
    public static java.util.List<com.eqms.dto.audittrail.AuditTrailChangeResponse> realChanges(java.util.List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes) {
        if (changes == null) return null;
        return changes.stream().filter(c -> {
            String before = c.oldValue() == null || c.oldValue().isBlank() ? null : c.oldValue().trim();
            String after = c.newValue() == null || c.newValue().isBlank() ? null : c.newValue().trim();
            return !java.util.Objects.equals(before, after);
        }).toList();
    }

    public void setStatus(UUID id, String status) {
        jdbc.update("update training_activities set status=?, version=version+1, updated_at=now() where id=?", status, id);
    }

    public void cancel(Map<String, Object> activity, String reason, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        String from = String.valueOf(activity.get("status"));
        jdbc.update("update training_activities set status='CANCELLED', cancel_reason=?, version=version+1, updated_at=now() where id=?", reason, id);
        event(OBJECT_ACTIVITY, id, id, "CANCELLED", Map.of("reason", reason, "from", from), actor == null ? null : actor.getId());
        auditActivity(actor, activity, "TRAINING_NUMBER_CANCELLED", from, "CANCELLED", reason);
    }

    public void open(Map<String, Object> activity, LocalDate approvedOn, LocalDate dueDate, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        jdbc.update("update training_activities set status='PLANNED', approved_on=?, due_date=?, version=version+1, updated_at=now() where id=?", approvedOn, dueDate, id);
        event(OBJECT_ACTIVITY, id, id, "OPENED", Map.of("approvedOn", approvedOn.toString(), "dueDate", dueDate.toString()), actor == null ? null : actor.getId());
        auditActivity(actor, activity, "TRAINING_ACTIVITY_OPENED", String.valueOf(activity.get("status")), "PLANNED",
                "Document approved; training due " + dueDate);
    }
}
