package com.eqms.service;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingImpactService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The Distribution List of a document: the departments the document is distributed to. The Document Control Officer chooses them instead of ticking "Requires Training"; the head of each department
 * assesses the impact of the document on the training matrix and says whether training is needed (SOP.0003 5.3.1). The department that owns the document is always on the list.
 * <p>
 * A document that has no revision yet carries its list on the document (revision null); the first revision takes it, and each later revision gets a copy of the list of the one before, or the list
 * the Officer set for the next revision. The list is changed freely until the approval is completed; after that departments can only be added, with a reason that goes to the Audit Trail, and
 * never taken off. A department that has assessed cannot be taken off at all. Training Management says where each department stands (the hook {@link TrainingRevisionHooks#distributionStates}).
 */
@Service
public class DocumentDistributionService {
    /** The statuses in which the list is changed freely: the approval is not completed yet. */
    private static final Set<String> FREE = Set.of("DRAFT", "PENDING_REVIEW", "PENDING_APPROVAL");
    /**
     * After the approval, while the training of the revision is still going on (Pending Training), a department can still be added (with a reason): it must assess and its people can still be
     * trained. From Ready for Publishing the training is over, so the list is closed (owner decision 2026-11-30).
     */
    private static final Set<String> ADD_ONLY = Set.of("PENDING_TRAINING");

    private final JdbcTemplate jdbc;
    private final DocumentAuthorizationService documents;
    private final AuditTrailService audit;
    @PersistenceContext
    private EntityManager entityManager;
    @Autowired(required = false)
    @Lazy
    private TrainingRevisionHooks trainingHooks;

    public DocumentDistributionService(JdbcTemplate jdbc, DocumentAuthorizationService documents, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.documents = documents;
        this.audit = audit;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ reading

    /** The list a document shows: the one of its latest revision, or the one it carries itself while it has no revision. */
    @Transactional(readOnly = true)
    public Map<String, Object> forDocument(UserAccount actor, UUID documentId) {
        DocumentRecord document = requireViewable(actor, documentId);
        UUID revisionId = latestRevisionWithList(documentId);
        if (revisionId != null) return forRevisionInner(actor, document, entityManager.find(DocumentRevisionRecord.class, revisionId));
        return build(actor, document, null, document.isTemplate() ? "TEMPLATE" : null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> forRevision(UserAccount actor, UUID revisionId) {
        DocumentRevisionRecord revision = entityManager.find(DocumentRevisionRecord.class, revisionId);
        if (revision == null || !documents.canViewRevision(actor, revision)) throw new AccessDeniedException("Revision access denied");
        return forRevisionInner(actor, revision.getDocument(), revision);
    }

    private Map<String, Object> forRevisionInner(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision) {
        return build(actor, document, revision, null);
    }

    private Map<String, Object> build(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision, String reason) {
        UUID revisionId = revision == null ? null : revision.getId();
        List<Map<String, Object>> lines = new ArrayList<>(jdbc.queryForList("""
            select dd.id, dd.department_id, d.name as department_name, h.full_name as head_name, (h.id is not null and h.status = 'Active') as head_active, dd.locked, dd.added_at, dd.added_reason
              from document_distribution dd join departments d on d.id = dd.department_id left join app_users h on h.id = d.department_head_id
             where dd.document_id = ? and dd.revision_id is not distinct from ?
             order by dd.locked desc, d.name
            """, document.getId(), revisionId));
        Map<UUID, Map<String, Object>> states = new LinkedHashMap<>();
        if (trainingHooks != null) {
            for (Map<String, Object> state : trainingHooks.distributionStates(document.getId(), revisionId)) states.put((UUID) state.get("id"), state);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> line : lines) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", line.get("id"));
            row.put("departmentId", line.get("department_id"));
            row.put("departmentName", line.get("department_name"));
            row.put("headName", line.get("head_name"));
            row.put("headActive", Boolean.TRUE.equals(line.get("head_active")));
            row.put("locked", Boolean.TRUE.equals(line.get("locked")));
            row.put("addedAt", line.get("added_at"));
            row.put("addedReason", line.get("added_reason"));
            Map<String, Object> state = states.get((UUID) line.get("id"));
            if (state != null) row.putAll(state);
            out.add(row);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("documentId", document.getId());
        result.put("revisionId", revisionId);
        result.put("departmentId", document.getDepartment() == null ? null : document.getDepartment().getId());
        result.put("lines", out);
        String mode = reason != null ? "NONE" : mode(actor, document, revision);
        result.put("mode", mode);
        result.put("editable", "FREE".equals(mode));
        result.put("canAdd", "FREE".equals(mode) || "ADD_ONLY".equals(mode));
        // the days of the training: the one the Officer chose, else the default of Training Properties
        Integer own = revision == null ? one("select training_days_override from documents where id = ?", document.getId()) : one("select training_days_override from document_revisions where id = ?", revisionId);
        Integer standard = one("select document_training_days_default from training_settings where id = 1", null);
        result.put("trainingDaysDefault", standard == null ? 10 : standard);
        result.put("trainingDaysOverride", own);
        result.put("trainingDays", own != null ? own : (standard == null ? 10 : standard));
        result.put("canEditTrainingDays", ("FREE".equals(mode) || "ADD_ONLY".equals(mode)) && !document.isTemplate());
        return result;
    }

    private Integer one(String sql, UUID id) {
        List<Integer> rows = id == null ? jdbc.queryForList(sql, Integer.class) : jdbc.queryForList(sql, Integer.class, id);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /**
     * The Document Control Officer chooses the number of days of the training (SOP.0001 5.3.1 step 5); null goes back to the default of Training Properties. Only a person who may change the list, and
     * only while it may still be changed (the training has not begun). The change goes to the Audit Trail with the old and the new value.
     */
    @Transactional
    public Map<String, Object> setTrainingDays(UserAccount actor, UUID documentId, UUID revisionId, Integer days) {
        DocumentRecord document;
        DocumentRevisionRecord revision = null;
        if (revisionId != null) {
            revision = entityManager.find(DocumentRevisionRecord.class, revisionId);
            if (revision == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Revision not found");
            document = revision.getDocument();
        } else {
            document = entityManager.find(DocumentRecord.class, documentId);
            if (document == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Document not found");
        }
        String mode = mode(actor, document, revision);
        if ("NONE".equals(mode) || document.isTemplate()) throw new AccessDeniedException("The number of days of the training cannot be changed by this user or in this status.");
        if (days != null && (days < 1 || days > 365)) throw new IllegalArgumentException("TRAINING_DAYS_OUT_OF_RANGE");
        Integer before = revision == null ? one("select training_days_override from documents where id = ?", document.getId()) : one("select training_days_override from document_revisions where id = ?", revision.getId());
        if (java.util.Objects.equals(before, days)) return revision == null ? build(actor, document, null, null) : forRevisionInner(actor, document, revision);
        if (revision == null) jdbc.update("update documents set training_days_override = ? where id = ?", days, document.getId());
        else jdbc.update("update document_revisions set training_days_override = ? where id = ?", days, revision.getId());
        Integer standard = one("select document_training_days_default from training_settings where id = 1", null);
        String from = before == null ? "default (" + standard + ")" : String.valueOf(before);
        String to = days == null ? "default (" + standard + ")" : String.valueOf(days);
        audit.logAs(actor, "DOCUMENT", label(document, null), document.getId(), "DISTRIBUTION_LIST_CHANGED", null, null,
                "Number of days of the training of " + label(document, revision) + " changed to " + to,
                List.of(new AuditTrailChangeResponse("Training Period (Days)", from, to)));
        if (trainingHooks != null) trainingHooks.onTrainingDaysChanged(document.getId(), revision == null ? null : revision.getId(), days != null ? days : (standard == null ? 10 : standard), actor);
        return revision == null ? build(actor, document, null, null) : forRevisionInner(actor, document, revision);
    }

    /** Only a person who holds the permission to manage the Distribution List (documents.distribution.manage) changes it: being the Author or a Co-Author of the draft is not enough. */
    public boolean mayChange(UserAccount actor) {
        return documents.canManageDistributionList(actor);
    }

    /** FREE: every change; ADD_ONLY: departments can be added; NONE: read only. Always NONE for a person without that permission. */
    private String mode(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision) {
        if (document.isTemplate() || !mayChange(actor)) return "NONE";
        if (revision == null) {
            return documents.canEditInitialDocumentDraft(actor, document) ? "FREE" : "NONE";
        }
        // SOP.0003 5.3.4: the list of the people must be settled before the training begins. Once the training of the revision has begun (its participants were notified, or it went on further), the list
        // is read only whatever the status of the revision; this is the server's answer, so neither the screen nor a changed request can bring the change back.
        if (trainingBegun(revision)) return "NONE";
        String status = revision.getStatus() == null ? "" : revision.getStatus().getCode().toUpperCase();
        if (FREE.contains(status)) return "FREE";
        if (ADD_ONLY.contains(status)) return "ADD_ONLY";
        return "NONE";
    }

    /** Has the training of the revision begun? Training Management's own definition of the activity of a revision and of "begun" (the impact and the list of the people use the same), so they never disagree. */
    private boolean trainingBegun(DocumentRevisionRecord revision) {
        if (revision == null || revision.getId() == null) return false;
        return Boolean.TRUE.equals(jdbc.queryForObject(TrainingImpactService.trainingBegunSql(), Boolean.class, revision.getId()));
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ the list of a document without a revision

    /**
     * Sets the list the document carries (the departments it will be distributed to; the department of the document is always on it). Used when the draft is created or saved, and when the
     * Officer prepares the next revision. The caller has checked who may do it. Returns the lines that were added.
     */
    @Transactional
    public List<UUID> replaceForDocument(UserAccount actor, DocumentRecord document, Collection<UUID> wanted) {
        if (document == null || document.isTemplate()) return List.of();
        return replace(actor, document, null, wanted, null, true);
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ the list of a revision

    @Transactional
    public Map<String, Object> replaceForRevision(UserAccount actor, UUID revisionId, Collection<UUID> wanted, String reason) {
        DocumentRevisionRecord revision = entityManager.find(DocumentRevisionRecord.class, revisionId);
        if (revision == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Revision not found");
        DocumentRecord document = revision.getDocument();
        String mode = mode(actor, document, revision);
        if ("NONE".equals(mode)) throw new AccessDeniedException("The Distribution List of this revision cannot be changed by this user or in this status.");
        boolean addOnly = "ADD_ONLY".equals(mode);
        if (addOnly && !StringUtils.hasText(reason)) throw new IllegalArgumentException("A reason is required to add a department after the approval.");
        List<UUID> added = replace(actor, document, revision, wanted, addOnly ? reason.trim() : null, !addOnly);
        if (trainingHooks != null && !added.isEmpty()) trainingHooks.onDistributionChanged(document.getId(), revisionId, added, actor);
        return forRevisionInner(actor, document, revision);
    }

    private List<UUID> replace(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision, Collection<UUID> wanted, String reason, boolean mayRemove) {
        UUID revisionId = revision == null ? null : revision.getId();
        UUID owner = document.getDepartment() == null ? null : document.getDepartment().getId();
        Set<UUID> target = new LinkedHashSet<>(wanted == null ? List.<UUID>of() : wanted);
        target.remove(null);
        if (owner != null) target.add(owner);
        for (UUID id : target) {
            Integer found = jdbc.queryForObject("select count(*) from departments where id = ? and is_active", Integer.class, id);
            if (found == null || found == 0) throw new IllegalArgumentException("A department of the Distribution List was not found or is not active.");
        }
        Map<UUID, Map<String, Object>> current = new LinkedHashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("select dd.id, dd.department_id, dd.locked, d.name from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ? and dd.revision_id is not distinct from ?", document.getId(), revisionId)) {
            current.put((UUID) row.get("department_id"), row);
        }
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        List<UUID> added = new ArrayList<>();
        for (UUID department : target) {
            if (current.containsKey(department)) continue;
            UUID id = UUID.randomUUID();
            jdbc.update("insert into document_distribution(id, document_id, revision_id, department_id, locked, added_by, added_reason) values (?,?,?,?,?,?,?)",
                    id, document.getId(), revisionId, department, department.equals(owner), actor == null ? null : actor.getId(), reason);
            added.add(id);
            changes.add(new AuditTrailChangeResponse("Department added to the Distribution List", null, nameOf(department)));
        }
        for (Map.Entry<UUID, Map<String, Object>> row : current.entrySet()) {
            if (target.contains(row.getKey())) continue;
            if (!mayRemove) throw new IllegalStateException("A department cannot be taken off the Distribution List after the approval.");
            if (Boolean.TRUE.equals(row.getValue().get("locked"))) continue;
            Integer assessed = jdbc.queryForObject("select count(*) from training_impact_assessments where distribution_id = ?", Integer.class, row.getValue().get("id"));
            if (assessed != null && assessed > 0) {
                throw new IllegalStateException("The department " + row.getValue().get("name") + " has already assessed the impact of this document and cannot be taken off the Distribution List.");
            }
            jdbc.update("delete from document_distribution where id = ?", row.getValue().get("id"));
            changes.add(new AuditTrailChangeResponse("Department taken off the Distribution List", String.valueOf(row.getValue().get("name")), null));
        }
        if (!changes.isEmpty() && actor != null && document.getId() != null) {
            String comment = "Distribution List of " + label(document, revision) + ": " + changes.size() + " change(s)" + (StringUtils.hasText(reason) ? ". Reason: " + reason : "");
            audit.logAs(actor, "DOCUMENT", label(document, null), document.getId(), "DISTRIBUTION_LIST_CHANGED", null, null, comment, changes);
        }
        return added;
    }

    /**
     * A revision was created: it takes the list the document carries (the first revision, or the one the Officer set for this one), else a copy of the list of the revision before, else only the
     * department of the document. Training Management calls it from its door, in the transaction of the creation. Safe to call twice.
     */
    @Transactional
    public void attachToRevision(DocumentRecord document, DocumentRevisionRecord revision, UserAccount actor) {
        if (document == null || revision == null || revision.getId() == null || document.isTemplate()) return;
        Integer own = jdbc.queryForObject("select count(*) from document_distribution where revision_id = ?", Integer.class, revision.getId());
        if (own != null && own > 0) return;
        // the days the Officer chose while the document carried its list go to the revision (once)
        jdbc.update("update document_revisions set training_days_override = (select training_days_override from documents where id = ?) where id = ? and training_days_override is null", document.getId(), revision.getId());
        jdbc.update("update documents set training_days_override = null where id = ?", document.getId());
        Integer carried = jdbc.queryForObject("select count(*) from document_distribution where document_id = ? and revision_id is null", Integer.class, document.getId());
        if (carried != null && carried > 0) {
            jdbc.update("update document_distribution set revision_id = ? where document_id = ? and revision_id is null", revision.getId(), document.getId());
        } else {
            UUID before = jdbc.queryForList("""
                select dd.revision_id from document_distribution dd join document_revisions r on r.id = dd.revision_id
                 where dd.document_id = ? and dd.revision_id <> ? order by r.created_at desc limit 1
                """, UUID.class, document.getId(), revision.getId()).stream().findFirst().orElse(null);
            if (before != null) {
                jdbc.update("""
                    insert into document_distribution(id, document_id, revision_id, department_id, locked, added_by, added_reason)
                    select gen_random_uuid(), document_id, ?, department_id, locked, ?, 'Copied from the previous revision' from document_distribution where revision_id = ?
                    """, revision.getId(), actor == null ? null : actor.getId(), before);
            }
        }
        UUID owner = document.getDepartment() == null ? null : document.getDepartment().getId();
        if (owner != null) {
            jdbc.update("""
                insert into document_distribution(id, document_id, revision_id, department_id, locked, added_by)
                select gen_random_uuid(), ?, ?, ?, true, ?
                 where not exists (select 1 from document_distribution where revision_id = ? and department_id = ?)
                """, document.getId(), revision.getId(), owner, actor == null ? null : actor.getId(), revision.getId(), owner);
            jdbc.update("update document_distribution set locked = true where revision_id = ? and department_id = ?", revision.getId(), owner);
        }
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ helpers

    private DocumentRecord requireViewable(UserAccount actor, UUID documentId) {
        DocumentRecord document = entityManager.find(DocumentRecord.class, documentId);
        if (document == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Document not found");
        if (!documents.canViewDocument(actor, document)) throw new AccessDeniedException("Document access denied");
        return document;
    }

    private UUID latestRevisionWithList(UUID documentId) {
        return jdbc.queryForList("""
            select r.id from document_revisions r where r.document_id = ? and exists (select 1 from document_distribution dd where dd.revision_id = r.id)
             order by r.created_at desc limit 1
            """, UUID.class, documentId).stream().findFirst().orElse(null);
    }

    private String nameOf(UUID departmentId) {
        return jdbc.queryForList("select name from departments where id = ?", String.class, departmentId).stream().findFirst().orElse(String.valueOf(departmentId));
    }

    private static String label(DocumentRecord document, DocumentRevisionRecord revision) {
        String number = document.getDocumentNumber() == null ? "" : document.getDocumentNumber();
        return revision == null ? number : number + " revision " + revision.getRevisionNumber();
    }
}
