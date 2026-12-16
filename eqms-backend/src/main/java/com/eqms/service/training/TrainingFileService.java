package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ClamAvScanService;
import com.eqms.service.FileStorageService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The files of a training activity: the content and the test (materials), and the scans of the sheets and tests that were signed on paper. A file must be a PDF,
 * a picture or an Office document of a bounded size, its type is checked on the content and not only on the name, and it is scanned for malware. It is stored
 * in the records bucket with its SHA-256 and never changed or deleted. Materials can be added and marked as removed only until their content is reviewed. A paper
 * scan is received by a second person who checked it against the paper; receiving it records the paper signature of the person it belongs to.
 */
@Service
public class TrainingFileService {
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private static final int MAX_VIDEO_BYTES = 100 * 1024 * 1024;
    private static final Map<String, String> TYPES = Map.of(
            "pdf", "application/pdf", "png", "image/png", "jpg", "image/jpeg", "jpeg", "image/jpeg",
            "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "mp4", "video/mp4");

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final TrainingStore store;
    private final AuditTrailService audit;
    private final FileStorageService files;
    private final ClamAvScanService virusScan;
    private final com.eqms.service.OnlyOfficeDocumentEditService onlyOffice;
    private final TrainingPreviewMarking marking;

    public TrainingFileService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, AuditTrailService audit, FileStorageService files, ClamAvScanService virusScan, com.eqms.service.OnlyOfficeDocumentEditService onlyOffice, TrainingPreviewMarking marking) {
        this.jdbc = jdbc;
        this.access = access;
        this.store = store;
        this.marking = marking;
        this.audit = audit;
        this.files = files;
        this.virusScan = virusScan;
        this.onlyOffice = onlyOffice;
    }

    public record RemoveRequest(String reason) {}

    // ----------------------------------------------------------------------------------------------------------------------------- reading

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID activityId) {
        Map<String, Object> activity = readable(actor, activityId);
        boolean manager = canManage(actor, activity);
        boolean answerKeyViewer = canSeeAnswerKey(actor, activity);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("materials", TrainingRows.camel(jdbc.queryForList("""
            select m.id, m.title, m.purpose, m.session_id, (select s.session_no from training_sessions s where s.id = m.session_id) as session_no, m.link_url, m.original_name, m.content_type, m.size_bytes, m.sha256, m.created_at, m.removed_at, m.remove_reason, u.full_name as uploaded_by_name
              from training_materials m join app_users u on u.id = m.uploaded_by where m.activity_id=? """ + (manager ? " " : " and m.removed_at is null ") + (answerKeyViewer ? " " : " and m.purpose <> 'ANSWER_KEY' ") + " order by m.created_at", activityId)));
        out.put("canSeeAnswerKey", answerKeyViewer);
        out.put("evidence", manager || access.has(actor, "training.activity.view") ? TrainingRows.camel(jdbc.queryForList("""
            select e.id, e.kind, e.original_name, e.content_type, e.size_bytes, e.sha256, e.remark, e.form_used, e.uploaded_at, e.received_at, e.participant_id, p.full_name as participant_name, e.pack_id, k.pack_code,
                   u.full_name as uploaded_by_name, r.full_name as received_by_name
              from training_paper_evidence e join app_users u on u.id = e.uploaded_by left join app_users r on r.id = e.received_by left join training_participants p on p.id = e.participant_id
              left join training_paper_packs k on k.id = e.pack_id
             where e.activity_id=? order by e.uploaded_at
            """, activityId)) : List.of());
        out.put("canUploadMaterial", manager && "PLANNED".equals(String.valueOf(activity.get("status"))) && !contentLocked(activityId));
        out.put("canUploadEvidence", conductor(actor, activity) && Set.of("NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION").contains(String.valueOf(activity.get("status"))));
        out.put("canReceive", conductor(actor, activity));
        return out;
    }

    private Map<String, Object> readable(UserAccount actor, UUID activityId) {
        Map<String, Object> activity = store.activity(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Integer participant = jdbc.queryForObject("select count(*) from training_participants where activity_id=? and person_user_id=?", Integer.class, activityId, actor.getId());
        if (participant != null && participant > 0 && Set.of("NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION", "COMPLETED").contains(String.valueOf(activity.get("status")))) return activity;
        if (access.namedInActivityFlow(actor, activityId)) return activity; // trainer, approvers, list preparer (owner 2026-12-04)
        access.require(actor, "training.activity.view");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        return activity;
    }

    private boolean canManage(UserAccount actor, Map<String, Object> activity) {
        return access.has(actor, "training.activity.organize") && access.inScope(actor, (UUID) activity.get("organizer_department_id"));
    }

    /** The answer key is for the organizers and for the people asked to review or approve the content; nobody else, not even the participants. */
    private boolean canSeeAnswerKey(UserAccount actor, Map<String, Object> activity) {
        if (canManage(actor, activity)) return true;
        Integer assigned = jdbc.queryForObject("select count(*) from training_approval_assignments where object_type='TRAINING_ACTIVITY' and object_id=? and assignee_user_id=? and step_code in ('CONTENT_REVIEW','CONTENT_APPROVE')",
                Integer.class, activity.get("id"), actor.getId());
        return assigned != null && assigned > 0;
    }

    private boolean conductor(UserAccount actor, Map<String, Object> activity) {
        return access.has(actor, "training.activity.conduct", "training.activity.organize") && access.inScope(actor, (UUID) activity.get("organizer_department_id"));
    }

    private boolean contentLocked(UUID activityId) {
        Integer count = jdbc.queryForObject("select count(*) from training_active_confirmations where activity_id=? and kind in ('CONTENT_REVIEWED','CONTENT_APPROVED')", Integer.class, activityId);
        return count != null && count > 0;
    }

    // ----------------------------------------------------------------------------------------------------------------------------- materials

    @Transactional
    public Map<String, Object> uploadMaterial(UserAccount actor, UUID activityId, MultipartFile file, String title, String purpose) {
        return uploadMaterial(actor, activityId, file, title, purpose, null);
    }

    /** The session the material is for (null: shared by every session of the activity). */
    @Transactional
    public Map<String, Object> uploadMaterial(UserAccount actor, UUID activityId, MultipartFile file, String title, String purpose, UUID sessionId) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        if (!"PLANNED".equals(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (contentLocked(activityId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        String kind = purpose == null || purpose.isBlank() ? "CONTENT" : purpose;
        if (!Set.of("CONTENT", "EXAM", "ANSWER_KEY").contains(kind)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        // The exam file and the answer key come only from an approved assessment of the library (Training Assessments), never from a file put in by hand (owner decision 2026-11-23).
        if (!"CONTENT".equals(kind)) throw new ResponseStatusException(HttpStatus.CONFLICT, TrainingAssessmentLibraryService.LIBRARY_ONLY);
        UUID forSession = sessionOf(activityId, sessionId);
        Checked checked = check(file);
        String name = title == null || title.isBlank() ? checked.name() : title.trim();
        if (name.length() > 255) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        UUID id = UUID.randomUUID();
        FileStorageService.StorageWriteResult stored = write("training/materials/" + activityId + "/" + id + "." + checked.extension(), checked);
        jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,?,?,?,?,?,?,?,?,?)",
                id, activityId, forSession, name, kind, checked.name(), stored.provider(), stored.storedPath(), checked.contentType(), checked.bytes().length, checked.sha256(), actor.getId());
        store.event(TrainingStore.OBJECT_ACTIVITY, id, activityId, "MATERIAL_ADDED", Map.of("name", checked.name(), "sha256", checked.sha256()), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_MATERIAL_ADDED", null, null, name + " (SHA-256 " + checked.sha256().substring(0, 12) + ")",
                List.of(TrainingStore.change("Material", null, name), TrainingStore.change("File Name", null, checked.name()), TrainingStore.change("Purpose", null, TrainingStore.words(String.valueOf(kind))), TrainingStore.change("Session", null, sessionLabel(forSession))));
        return list(actor, activityId);
    }

    /**
     * A material made by the system (the copy "For only information" of the revision, SOP.0001 5.3.2): added to the activity while its content is not yet reviewed, with the same audit as a file
     * put in by hand. Nothing is added to an activity that is not Planned or whose content was reviewed. Returns whether it was added.
     */
    @Transactional
    public boolean addGeneratedMaterial(UUID uploaderId, UUID activityId, byte[] pdf, String fileName, String title) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElse(null);
        if (activity == null || !"PLANNED".equals(String.valueOf(activity.get("status"))) || contentLocked(activityId)) return false;
        Checked checked = verify(fileName, "pdf", pdf);
        UUID id = UUID.randomUUID();
        FileStorageService.StorageWriteResult stored = write("training/materials/" + activityId + "/" + id + ".pdf", checked);
        jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,?,?,?,?,?,?,?,?,?)",
                id, activityId, null, title, "CONTENT", checked.name(), stored.provider(), stored.storedPath(), checked.contentType(), checked.bytes().length, checked.sha256(), uploaderId);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, activityId, "MATERIAL_ADDED", Map.of("name", checked.name(), "sha256", checked.sha256(), "generated", true), uploaderId);
        store.auditActivityBySystem(activity, "TRAINING_MATERIAL_ADDED", null, null, title + " (made by the system from the approved revision; file " + checked.name() + ", SHA-256 " + checked.sha256().substring(0, 12) + ")");
        return true;
    }

    public record LibraryCopyRequest(UUID materialId, UUID sessionId) {}

    /**
     * The materials of earlier trainings that can be used again (DEC-TRAINING-2026-11-27-01 F6): the content files and links of the activities of the departments the person may act in,
     * each file once. Using one is a copy into the activity, so the content of the activity is still reviewed and approved (SOP.0003 5.3.5).
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> library(UserAccount actor, String search) {
        access.require(actor, "training.activity.organize");
        List<Object> args = new ArrayList<>();
        String scope = "";
        if (!access.allDepartments(actor)) {
            UUID own = access.departmentOf(actor);
            scope = " and a.organizer_department_id = ?";
            args.add(own == null ? new UUID(0, 0) : own);
        }
        String needle = "";
        if (search != null && !search.isBlank()) {
            needle = " and (eqms_fold(m.title) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(m.original_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(a.training_number) like eqms_fold(?) escape '\\')";
            String like = "%" + search.trim().toLowerCase(java.util.Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            args.add(like); args.add(like); args.add(like);
        }
        return TrainingRows.camel(jdbc.queryForList("""
            select * from (
              select distinct on (coalesce(m.sha256, m.link_url)) m.id, m.title, m.original_name, m.size_bytes, m.link_url, m.created_at, a.training_number, training_activity_topics(a.id) as training_topics
                from training_materials m join training_activities a on a.id = m.activity_id
               where m.purpose = 'CONTENT' and m.removed_at is null and a.status <> 'CANCELLED'""" + scope + needle + """
               order by coalesce(m.sha256, m.link_url), m.created_at desc) x
             order by x.created_at desc limit 50
            """, args.toArray()));
    }

    @Transactional
    public Map<String, Object> copyFromLibrary(UserAccount actor, UUID activityId, LibraryCopyRequest request) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        if (!"PLANNED".equals(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (contentLocked(activityId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        if (request == null || request.materialId() == null) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        Map<String, Object> source = jdbc.queryForList("""
            select m.*, a.organizer_department_id as source_department, a.training_number as source_number from training_materials m join training_activities a on a.id = m.activity_id
             where m.id = ? and m.purpose = 'CONTENT' and m.removed_at is null
            """, request.materialId()).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        // a department's material is used by that department, unless the person may act on every department
        access.requireScope(actor, (UUID) source.get("source_department"));
        UUID forSession = sessionOf(activityId, request.sessionId());
        UUID id = UUID.randomUUID();
        String title = String.valueOf(source.get("title"));
        if (source.get("link_url") != null) {
            jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, link_url, uploaded_by) values (?,?,?,?,'CONTENT',?,?)", id, activityId, forSession, title, source.get("link_url"), actor.getId());
        } else {
            jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,?,'CONTENT',?,?,?,?,?,?,?)",
                    id, activityId, forSession, title, source.get("original_name"), source.get("provider"), source.get("stored_path"), source.get("content_type"), source.get("size_bytes"), source.get("sha256"), actor.getId());
        }
        store.event(TrainingStore.OBJECT_ACTIVITY, id, activityId, "MATERIAL_ADDED", Map.of("name", title, "copiedFrom", String.valueOf(source.get("source_number"))), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_MATERIAL_ADDED", null, null, title + " (copied from " + source.get("source_number") + ")",
                List.of(TrainingStore.change("Material", null, title), TrainingStore.change("Copied From", null, String.valueOf(source.get("source_number"))), TrainingStore.change("Session", null, sessionLabel(forSession))));
        return list(actor, activityId);
    }

    /** A link (for example a video or a web page) as training content. It is outside the controlled files: nothing is stored or fingerprinted, and the screen says so. */
    @Transactional
    public Map<String, Object> addLink(UserAccount actor, UUID activityId, String title, String url) {
        return addLink(actor, activityId, title, url, null);
    }

    @Transactional
    public Map<String, Object> addLink(UserAccount actor, UUID activityId, String title, String url, UUID sessionId) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        if (!"PLANNED".equals(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (contentLocked(activityId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        String link = url == null ? "" : url.trim();
        java.net.URI uri;
        try { uri = java.net.URI.create(link); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("TRAINING_LINK_INVALID"); }
        if (link.length() > 1000 || uri.getHost() == null || !"https".equalsIgnoreCase(uri.getScheme())) throw new IllegalArgumentException("TRAINING_LINK_INVALID");
        String name = title == null || title.isBlank() ? uri.getHost() : title.trim();
        if (name.length() > 255) throw new IllegalArgumentException("TRAINING_LINK_INVALID");
        UUID forSession = sessionOf(activityId, sessionId);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, link_url, uploaded_by) values (?,?,?,?,'CONTENT',?,?)", id, activityId, forSession, name, link, actor.getId());
        store.event(TrainingStore.OBJECT_ACTIVITY, id, activityId, "MATERIAL_LINK_ADDED", Map.of("title", name, "url", link), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_MATERIAL_LINK_ADDED", null, null, name + " (" + link + ")",
                List.of(TrainingStore.change("Material", null, name), TrainingStore.change("Link", null, link), TrainingStore.change("Session", null, sessionLabel(forSession))));
        return list(actor, activityId);
    }

    /** The session a material is for: one of the activity (not cancelled), or null for every session. */
    private UUID sessionOf(UUID activityId, UUID sessionId) {
        if (sessionId == null) return null;
        Integer found = jdbc.queryForObject("select count(*) from training_sessions where id = ? and activity_id = ? and status <> 'CANCELLED'", Integer.class, sessionId, activityId);
        if (found == null || found == 0) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        return sessionId;
    }

    private String sessionLabel(UUID sessionId) {
        if (sessionId == null) return "All sessions";
        return "Session " + jdbc.queryForObject("select session_no from training_sessions where id = ?", Integer.class, sessionId);
    }

    @Transactional
    public Map<String, Object> removeMaterial(UserAccount actor, UUID id, RemoveRequest request) {
        Map<String, Object> m = jdbc.queryForList("select * from training_materials where id=? for update", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) m.get("activity_id");
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        // The exam file and the answer key go together with the assessment of the library they were made from: they are taken off by taking the assessment off.
        if (!"CONTENT".equals(m.get("purpose"))) throw new ResponseStatusException(HttpStatus.CONFLICT, TrainingAssessmentLibraryService.LIBRARY_ONLY);
        if (m.get("removed_at") != null || !"PLANNED".equals(String.valueOf(activity.get("status"))) || contentLocked(activityId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        jdbc.update("update training_materials set removed_at=now(), removed_by=?, remove_reason=? where id=?", actor.getId(), request.reason().trim(), id);
        store.auditActivity(actor, activity, "TRAINING_MATERIAL_REMOVED", null, null, m.get("title") + ": " + request.reason().trim(),
                List.of(TrainingStore.change("Material", m.get("title"), null), TrainingStore.change("Reason for Removal", null, request.reason().trim())));
        return list(actor, activityId);
    }

    @Transactional
    public Map<String, Object> downloadMaterial(UserAccount actor, UUID id) {
        Map<String, Object> m = jdbc.queryForList("select * from training_materials where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> activity = readable(actor, (UUID) m.get("activity_id"));
        if (m.get("removed_at") != null && !canManage(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        if (m.get("link_url") != null) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        if ("ANSWER_KEY".equals(m.get("purpose")) && !canSeeAnswerKey(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        return read(actor, activity, m, "TRAINING_MATERIAL_DOWNLOADED");
    }

    private Map<String, Object> viewable(UserAccount actor, UUID id) {
        Map<String, Object> m = jdbc.queryForList("select * from training_materials where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (m.get("link_url") != null) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        Map<String, Object> activity = readable(actor, (UUID) m.get("activity_id"));
        if (m.get("removed_at") != null && !canManage(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        if ("ANSWER_KEY".equals(m.get("purpose")) && !canSeeAnswerKey(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        m.put("_activity", activity);
        return m;
    }

    /** A PDF to look at in the browser, as it is stored. A Word file is shown by the OnlyOffice viewer instead (see viewConfigOfMaterial); nothing is converted. */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> previewMaterial(UserAccount actor, UUID id) {
        Map<String, Object> m = viewable(actor, id);
        if (!String.valueOf(m.get("original_name")).toLowerCase(Locale.ROOT).endsWith(".pdf")) throw new IllegalArgumentException("TRAINING_PREVIEW_UNAVAILABLE");
        // a view: it carries the watermark of the preview settings (the file that is downloaded does not)
        Map<String, Object> file = new java.util.HashMap<>(read(actor, (Map<String, Object>) m.get("_activity"), m, "TRAINING_MATERIAL_PREVIEWED"));
        if (file.get("bytes") instanceof byte[] bytes) file.put("bytes", marking.mark(bytes, actor));
        return file;
    }

    /** The read-only OnlyOffice viewer config of a Word file. The file is served to the document server by a token that names it, after its SHA-256 is checked. */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> viewConfigOfMaterial(UserAccount actor, UUID id) {
        Map<String, Object> m = viewable(actor, id);
        String name = String.valueOf(m.get("original_name"));
        if (!name.toLowerCase(Locale.ROOT).endsWith(".docx") || !onlyOffice.isConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "TRAINING_PREVIEW_UNAVAILABLE");
        store.auditActivity(actor, (Map<String, Object>) m.get("_activity"), "TRAINING_MATERIAL_PREVIEWED", null, null, name);
        return new java.util.LinkedHashMap<>(com.fasterxml.jackson.databind.json.JsonMapper.builder().build().convertValue(
                onlyOffice.buildStoredFileViewConfig("training-material", id, String.valueOf(m.get("sha256")), name, actor), Map.class));
    }

    /** The bytes the OnlyOffice document server fetches for the viewer (authenticated by its token, not by a session); the SHA-256 is checked. */
    @Transactional(readOnly = true)
    public byte[] materialBytesForViewer(UUID id) {
        Map<String, Object> m = jdbc.queryForList("select * from training_materials where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (m.get("link_url") != null || !String.valueOf(m.get("original_name")).toLowerCase(Locale.ROOT).endsWith(".docx")) throw new SecurityException(TrainingAccess.DENIED);
        try {
            byte[] bytes = files.readReportArtifact(String.valueOf(m.get("provider")), String.valueOf(m.get("stored_path")));
            if (!sha256(bytes).equals(m.get("sha256"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FILE_INTEGRITY_FAILED");
            return bytes;
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    // ----------------------------------------------------------------------------------------------------------------------------- paper evidence

    @Transactional
    public Map<String, Object> uploadEvidence(UserAccount actor, UUID activityId, MultipartFile file, String kind, UUID participantId, String remark, String formUsed, UUID packId) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!conductor(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        if (!Set.of("NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION").contains(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (kind == null || !Set.of("ATTENDANCE_SHEET", "ASSESSMENT", "CERTIFICATE", "OTHER").contains(kind)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        if (participantId != null) {
            Integer belongs = jdbc.queryForObject("select count(*) from training_participants where id=? and activity_id=?", Integer.class, participantId, activityId);
            if (belongs == null || belongs == 0) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
        }
        if (packId != null) {
            Integer ofActivity = jdbc.queryForObject("select count(*) from training_paper_packs where id=? and activity_id=?", Integer.class, packId, activityId);
            if (ofActivity == null || ofActivity == 0) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        }
        if (formUsed != null && formUsed.trim().length() > 80) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        Checked checked = check(file);
        // a scan is a PDF (a picture cannot carry the watermark of the preview); a filled Office file is still accepted
        if (Set.of("mp4", "png", "jpg", "jpeg").contains(checked.extension())) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        UUID id = UUID.randomUUID();
        FileStorageService.StorageWriteResult stored = write("training/paper-evidence/" + activityId + "/" + id + "." + checked.extension(), checked);
        jdbc.update("insert into training_paper_evidence(id, activity_id, participant_id, kind, original_name, provider, stored_path, content_type, size_bytes, sha256, remark, form_used, uploaded_by, pack_id) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                id, activityId, participantId, kind, checked.name(), stored.provider(), stored.storedPath(), checked.contentType(), checked.bytes().length, checked.sha256(),
                remark == null || remark.isBlank() ? null : remark.trim(), formUsed == null || formUsed.isBlank() ? null : formUsed.trim(), actor.getId(), packId);
        store.auditActivity(actor, activity, "TRAINING_PAPER_EVIDENCE_UPLOADED", null, null, kind + ": " + checked.name() + (formUsed == null || formUsed.isBlank() ? "" : " [form " + formUsed.trim() + "]") + (packId == null ? "" : " [copy " + jdbc.queryForObject("select pack_code from training_paper_packs where id=?", String.class, packId) + "]") + " (SHA-256 " + checked.sha256().substring(0, 12) + ")",
                java.util.List.of(com.eqms.util.AuditChanges.of("Evidence File",null,checked.name()), com.eqms.util.AuditChanges.of("Kind",null,String.valueOf(kind)), com.eqms.util.AuditChanges.of("SHA-256 Checksum",null,checked.sha256())));
        if (packId != null) returnCopyByScan(actor, activity, packId, checked.name());
        return list(actor, activityId);
    }

    /**
     * A numbered paper copy comes back only by its scan (owner decision 2026-10-30): the first scan uploaded for an Issued copy closes it as Returned. A copy that is already Returned, Lost or Voided is not
     * changed again (one closing event for each copy). The change is in the Audit Trail with the code of the copy and the name of the scan.
     */
    private void returnCopyByScan(UserAccount actor, Map<String, Object> activity, UUID packId, String scanName) {
        int closed = jdbc.update("insert into training_paper_pack_events(id, pack_id, status, reason, by_user) values (?,?,'RETURNED',null,?) on conflict (pack_id) do nothing", UUID.randomUUID(), packId, actor.getId());
        if (closed == 0) return;
        String code = jdbc.queryForObject("select pack_code from training_paper_packs where id=?", String.class, packId);
        store.auditActivity(actor, activity, "TRAINING_PAPER_COPY_RETURNED", "ISSUED", "RETURNED", code + ". Returned by the scan " + scanName,
                java.util.List.of(TrainingStore.change("Paper Copy", code, "Returned")));
    }

    /** Most pages of one scanned batch (the reader of the codes stops there), so a hostile file cannot keep the server rendering. */
    // its own limit: it used to follow the one of Recall by Scan, which was raised without any decision about training scans
    private static final int MAX_BATCH_PAGES = 200;

    /**
     * One scanned file with the pages of many people, in any order (owner decision 2026-10-30). Every page carries the QR code of its copy (TrainingPaperQr): the server reads it, puts the pages of the same
     * copy and person together in the order of their page numbers, stores one file for each person (kind by the copy: the test of a trainee, or the sheet of the session), and closes each copy as Returned by
     * its scan. A page without a readable code, or with a code of another activity, is never guessed: it is listed in the answer so that it is scanned again. The same pages sent twice are not stored twice.
     * The scans still have to be checked against the paper by a second person (receiveEvidence).
     */
    @Transactional
    public Map<String, Object> uploadScanBatch(UserAccount actor, UUID activityId, MultipartFile file) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!conductor(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        if (!Set.of("NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION").contains(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (file == null || file.isEmpty() || file.getSize() > MAX_VIDEO_BYTES) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        String original = file.getOriginalFilename() == null ? "scan.pdf" : file.getOriginalFilename().replace('\\', '/');
        String batchName = original.substring(original.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").trim();
        if (!batchName.toLowerCase(Locale.ROOT).endsWith(".pdf")) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        byte[] bytes;
        try { bytes = file.getBytes(); } catch (IOException e) { throw new IllegalArgumentException("TRAINING_FILE_REJECTED"); }
        Checked batch = verify(batchName, "pdf", bytes);

        List<com.eqms.service.ControlledCopyScanCodeService.PageScan> scans;
        int total;
        try (org.apache.pdfbox.pdmodel.PDDocument source = org.apache.pdfbox.Loader.loadPDF(bytes)) {
            total = source.getNumberOfPages();
            if (total > MAX_BATCH_PAGES) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "TRAINING_SCAN_BATCH_TOO_LARGE");
            scans = com.eqms.service.ControlledCopyScanCodeService.decodePages(bytes);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        }

        record Group(UUID packId, String packCode, String packKind, java.util.TreeMap<Integer, Integer> pages, int[] expected, int[] duplicates) {}
        Map<String, Group> groups = new LinkedHashMap<>();
        Map<String, Object[]> groupPeople = new LinkedHashMap<>();
        List<Integer> unrecognised = new java.util.ArrayList<>();
        for (var scan : scans) {
            var code = TrainingPaperQr.parse(scan.rawValue());
            if (!"FOREIGN".equals(scan.status()) || code.isEmpty()) { unrecognised.add(scan.index() + 1); continue; }
            var pack = jdbc.queryForList("select id, pack_kind, session_id from training_paper_packs where pack_code = ? and activity_id = ?", code.get().packCode(), activityId).stream().findFirst();
            if (pack.isEmpty()) { unrecognised.add(scan.index() + 1); continue; }
            UUID participantId = null;
            String participantName = null;
            if (code.get().person() != null) {
                var people = jdbc.queryForList("select id, full_name from training_participants where session_id = ? and replace(id::text, '-', '') like ?", pack.get().get("session_id"), code.get().person().replaceAll("[^0-9a-fA-F]", "") + "%");
                if (people.size() != 1) { unrecognised.add(scan.index() + 1); continue; }
                participantId = (UUID) people.get(0).get("id");
                participantName = String.valueOf(people.get(0).get("full_name"));
            }
            String key = code.get().packCode() + "|" + participantId;
            Group g = groups.computeIfAbsent(key, k -> new Group((UUID) pack.get().get("id"), code.get().packCode(), String.valueOf(pack.get().get("pack_kind")), new java.util.TreeMap<>(), new int[] {0}, new int[] {0}));
            if (g.pages().containsKey(code.get().page())) { g.duplicates()[0]++; continue; }
            g.pages().put(code.get().page(), scan.index());
            g.expected()[0] = Math.max(g.expected()[0], code.get().pages());
            if (participantId != null) groupPeople.put(key, new Object[] {participantId, participantName});
        }

        List<Map<String, Object>> report = new java.util.ArrayList<>();
        int stored = 0;
        try (org.apache.pdfbox.pdmodel.PDDocument source = org.apache.pdfbox.Loader.loadPDF(bytes)) {
            for (Map.Entry<String, Group> entry : groups.entrySet()) {
                Group g = entry.getValue();
                Object[] who = groupPeople.get(entry.getKey());
                byte[] part;
                try (org.apache.pdfbox.pdmodel.PDDocument target = new org.apache.pdfbox.pdmodel.PDDocument(); java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream()) {
                    // the same pages always give the same bytes (no random document id), so the same batch sent twice is recognised by its SHA-256
                    target.setDocumentId(1L);
                    for (int index : g.pages().values()) target.importPage(source.getPage(index));
                    target.save(out);
                    part = out.toByteArray();
                }
                String personText = who == null ? "" : "-" + String.valueOf(who[1]).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-").trim();
                String name = g.packCode().replace('/', '-') + personText + "-scan.pdf";
                Checked checked = verify(name, "pdf", part);
                boolean complete = g.pages().size() == g.expected()[0];
                String state;
                Integer same = jdbc.queryForObject("select count(*) from training_paper_evidence where activity_id = ? and sha256 = ?", Integer.class, activityId, checked.sha256());
                if (same != null && same > 0) {
                    state = "ALREADY_UPLOADED";
                } else {
                    UUID id = UUID.randomUUID();
                    FileStorageService.StorageWriteResult saved = write("training/paper-evidence/" + activityId + "/" + id + ".pdf", checked);
                    String kind = "EXAM".equals(g.packKind()) ? "ASSESSMENT" : "ATTENDANCE_SHEET";
                    String remark = "Sorted from the scanned batch " + batch.name() + " by the QR code" + (complete ? "" : ": " + g.pages().size() + " of " + g.expected()[0] + " page(s) found");
                    jdbc.update("insert into training_paper_evidence(id, activity_id, participant_id, kind, original_name, provider, stored_path, content_type, size_bytes, sha256, remark, form_used, uploaded_by, pack_id) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                            id, activityId, who == null ? null : who[0], kind, checked.name(), saved.provider(), saved.storedPath(), checked.contentType(), checked.bytes().length, checked.sha256(), remark, null, actor.getId(), g.packId());
                    store.auditActivity(actor, activity, "TRAINING_PAPER_EVIDENCE_UPLOADED", null, null, kind + ": " + checked.name() + " [copy " + g.packCode() + "] (SHA-256 " + checked.sha256().substring(0, 12) + "). " + remark,
                com.eqms.util.AuditChanges.with("Remark", remark == null ? null : String.valueOf(remark), com.eqms.util.AuditChanges.of("Evidence File",null,checked.name()), com.eqms.util.AuditChanges.of("Kind",null,String.valueOf(kind)), com.eqms.util.AuditChanges.of("SHA-256 Checksum",null,checked.sha256())));
                    returnCopyByScan(actor, activity, g.packId(), checked.name());
                    stored++;
                    state = complete ? "STORED" : "STORED_INCOMPLETE";
                }
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("packCode", g.packCode());
                row.put("person", who == null ? null : who[1]);
                row.put("pagesFound", g.pages().size());
                row.put("pagesExpected", g.expected()[0]);
                row.put("duplicatePages", g.duplicates()[0]);
                row.put("state", state);
                report.add(row);
            }
        } catch (IOException e) {
            throw new IllegalStateException("TRAINING_FILE_REJECTED", e);
        }
        store.auditActivity(actor, activity, "TRAINING_PAPER_SCAN_BATCH", null, null, "Batch " + batch.name() + " (SHA-256 " + batch.sha256().substring(0, 12) + "): " + total + " page(s), " + stored + " file(s) stored, " + unrecognised.size() + " page(s) not recognised" + (unrecognised.isEmpty() ? "" : " " + unrecognised),
                java.util.List.of(com.eqms.util.AuditChanges.of("Batch File",null,batch.name()), com.eqms.util.AuditChanges.of("SHA-256 Checksum",null,batch.sha256()), com.eqms.util.AuditChanges.of("Pages",null,total), com.eqms.util.AuditChanges.of("Files Stored",null,stored), com.eqms.util.AuditChanges.of("Pages Not Recognised",null,unrecognised.size())));
        Map<String, Object> answer = new LinkedHashMap<>();
        answer.put("totalPages", total);
        answer.put("stored", stored);
        answer.put("files", report);
        answer.put("unrecognisedPages", unrecognised);
        return answer;
    }

    /** A second person checks the scan against the paper. Then the paper signature of the person it belongs to is recorded. */
    @Transactional
    public Map<String, Object> receiveEvidence(UserAccount actor, UUID id) {
        Map<String, Object> e = jdbc.queryForList("select * from training_paper_evidence where id=? for update", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) e.get("activity_id");
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!conductor(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        if (e.get("received_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_EVIDENCE_ALREADY_RECEIVED");
        if (actor.getId().equals(e.get("uploaded_by"))) throw new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, TrainingStore.OBJECT_ACTIVITY, activity.get("training_number"), activityId, "checking a scan they uploaded themselves");
        jdbc.update("update training_paper_evidence set received_by=?, received_at=now() where id=?", actor.getId(), id);
        if (e.get("participant_id") != null) jdbc.update("update training_participants set sign_mode='PAPER_SCAN', version=version+1 where id=?", e.get("participant_id"));
        store.auditActivity(actor, activity, "TRAINING_PAPER_EVIDENCE_RECEIVED", null, null, e.get("original_name") + " checked against the paper",
                java.util.List.of(TrainingStore.change("File", null, e.get("original_name")), TrainingStore.change("Checked Against the Paper", "No", "Yes")));
        return list(actor, activityId);
    }

    @Transactional
    public Map<String, Object> downloadEvidence(UserAccount actor, UUID id) {
        Map<String, Object> e = jdbc.queryForList("select * from training_paper_evidence where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) e.get("activity_id");
        Map<String, Object> activity = store.activity(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.view");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        return read(actor, activity, e, "TRAINING_PAPER_EVIDENCE_DOWNLOADED");
    }

    // ------------------------------------------------------------------------------------------------------------ the scans of one person

    private static final String PERSON_EVIDENCE = """
        select e.id, e.kind, e.original_name, e.content_type, e.size_bytes, e.sha256, e.remark, e.form_used, e.uploaded_at, e.received_at, e.participant_id,
               (e.participant_id is null) as whole_session, u.full_name as uploaded_by_name, r.full_name as received_by_name
          from training_paper_evidence e join app_users u on u.id = e.uploaded_by left join app_users r on r.id = e.received_by
          left join training_participants p on p.id = e.participant_id
         where e.activity_id = ? and (p.person_user_id = ?
               or (e.participant_id is null and not ? and exists (select 1 from training_participants q where q.activity_id = e.activity_id and q.person_user_id = ?)))
        """;

    /**
     * The person sees the scans that belong to them alone; another person who may read the records (or the reviews, or the activity) of that person's department
     * also sees the scans of the whole session, such as the attendance sheet, because the person signed on it.
     */
    private Map<String, Object> personActivity(UserAccount actor, UUID personId, UUID activityId) {
        Map<String, Object> activity = store.activity(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (actor.getId().equals(personId)) {
            access.require(actor, "training.self.view");
            return activity;
        }
        access.require(actor, "training.record.view", "training.job_assignment.view", "training.activity.view");
        if (!access.allDepartments(actor)) {
            String own = actor.getDepartment() == null ? "" : actor.getDepartment().trim().toLowerCase();
            Integer sameDepartment = jdbc.queryForObject("select count(*) from app_users where id=? and lower(trim(coalesce(department,''))) = ?", Integer.class, personId, own);
            if ((sameDepartment == null || sameDepartment == 0) && !access.inScope(actor, (UUID) activity.get("organizer_department_id"))) throw new SecurityException(TrainingAccess.DENIED);
        }
        return activity;
    }

    private static final Map<String, String> PERSON_EVIDENCE_SORT = Map.of(
            "kind", "e.kind", "originalName", "lower(e.original_name)", "uploadedAt", "e.uploaded_at", "receivedAt", "e.received_at",
            "uploadedByName", "lower(u.full_name)", "formUsed", "lower(e.form_used)");

    /** The scans of that person in that activity: searched, sorted and paged by the server. */
    @Transactional(readOnly = true)
    public Map<String, Object> personEvidence(UserAccount actor, UUID personId, UUID activityId, String search, String sortBy, String sortDirection, int page, int limit) {
        Map<String, Object> activity = personActivity(actor, personId, activityId);
        boolean owner = actor.getId().equals(personId);
        List<Object> args = new java.util.ArrayList<>(List.of(activityId, personId, owner, personId));
        StringBuilder where = new StringBuilder();
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(e.original_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(e.form_used,'')) like eqms_fold(?) escape '\\' or eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(e.remark,'')) like eqms_fold(?) escape '\\')");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from (" + PERSON_EVIDENCE + where + ") c", Long.class, args.toArray());
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList(PERSON_EVIDENCE + where + TrainingRows.orderBy(sortBy, sortDirection, PERSON_EVIDENCE_SORT, "e.uploaded_at, e.id") + " limit ? offset ?", args.toArray());
        long count = total == null ? 0 : total;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("trainingNumber", activity.get("training_number"));
        out.put("trainingTopics", activity.get("training_topics"));
        out.put("data", TrainingRows.camel(rows));
        out.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return out;
    }

    /** The row of one scan of that person; the person and the activity are checked first, so a scan of another person or activity is never reached. */
    private Map<String, Object> personEvidenceRow(UserAccount actor, UUID personId, UUID activityId, UUID evidenceId, Map<String, Object> activity) {
        boolean owner = actor.getId().equals(personId);
        return jdbc.queryForList("select * from training_paper_evidence where id = ? and activity_id = ? and id in (select id from (" + PERSON_EVIDENCE + ") x)", evidenceId, activityId, activityId, personId, owner, personId)
                .stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    /** One scan of that person, to be shown in the page or saved. Both are recorded in the Audit Trail. */
    @Transactional
    public Map<String, Object> personEvidenceFile(UserAccount actor, UUID personId, UUID activityId, UUID evidenceId, boolean inline) {
        Map<String, Object> activity = personActivity(actor, personId, activityId);
        Map<String, Object> row = personEvidenceRow(actor, personId, activityId, evidenceId, activity);
        Map<String, Object> file = read(actor, activity, row, inline ? "TRAINING_PAPER_EVIDENCE_VIEWED" : "TRAINING_PAPER_EVIDENCE_DOWNLOADED");
        // a view carries the watermark of the preview settings (the file that is downloaded is the scan as it was filed)
        if (inline && String.valueOf(row.get("original_name")).toLowerCase(Locale.ROOT).endsWith(".pdf") && file.get("bytes") instanceof byte[] bytes) {
            file = new java.util.HashMap<>(file);
            file.put("bytes", marking.mark(bytes, actor));
        }
        return file;
    }

    /** The read-only OnlyOffice viewer config of a scanned Word file of that person. The file is served to the document server by a token that names it, after its SHA-256 is checked. */
    @Transactional
    public Map<String, Object> personEvidenceViewConfig(UserAccount actor, UUID personId, UUID activityId, UUID evidenceId) {
        Map<String, Object> activity = personActivity(actor, personId, activityId);
        Map<String, Object> row = personEvidenceRow(actor, personId, activityId, evidenceId, activity);
        String name = String.valueOf(row.get("original_name"));
        if (!name.toLowerCase(Locale.ROOT).endsWith(".docx") || !onlyOffice.isConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "TRAINING_PREVIEW_UNAVAILABLE");
        store.auditActivity(actor, activity, "TRAINING_PAPER_EVIDENCE_VIEWED", null, null, name);
        return new java.util.LinkedHashMap<>(com.fasterxml.jackson.databind.json.JsonMapper.builder().build().convertValue(
                onlyOffice.buildStoredFileViewConfig("training-evidence", evidenceId, String.valueOf(row.get("sha256")), name, actor), Map.class));
    }

    /** The bytes the OnlyOffice document server fetches for the viewer (authenticated by its token, not by a session); the SHA-256 is checked. */
    @Transactional(readOnly = true)
    public byte[] evidenceBytesForViewer(UUID id) {
        Map<String, Object> e = jdbc.queryForList("select * from training_paper_evidence where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!String.valueOf(e.get("original_name")).toLowerCase(Locale.ROOT).endsWith(".docx")) throw new SecurityException(TrainingAccess.DENIED);
        try {
            byte[] bytes = files.readReportArtifact(String.valueOf(e.get("provider")), String.valueOf(e.get("stored_path")));
            if (!sha256(bytes).equals(e.get("sha256"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FILE_INTEGRITY_FAILED");
            return bytes;
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    // ----------------------------------------------------------------------------------------------------------------------------- helpers

    private Map<String, Object> read(UserAccount actor, Map<String, Object> activity, Map<String, Object> row, String action) {
        try {
            byte[] bytes = files.readReportArtifact(String.valueOf(row.get("provider")), String.valueOf(row.get("stored_path")));
            if (!sha256(bytes).equals(row.get("sha256"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FILE_INTEGRITY_FAILED");
            store.auditActivity(actor, activity, action, null, null, String.valueOf(row.get("original_name")));
            return Map.of("bytes", bytes, "contentType", String.valueOf(row.get("content_type")), "name", String.valueOf(row.get("original_name")));
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    private FileStorageService.StorageWriteResult write(String key, Checked checked) {
        try {
            return files.storeReportArtifact(key, new ByteArrayInputStream(checked.bytes()), checked.contentType());
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    private record Checked(byte[] bytes, String name, String extension, String contentType, String sha256) {}

    private Checked check(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > MAX_VIDEO_BYTES) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        String original = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().replace('\\', '/');
        String name = original.substring(original.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").trim();
        int dot = name.lastIndexOf('.');
        String ext = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (name.isEmpty() || name.length() > 255 || !TYPES.containsKey(ext)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        if (file.getSize() > MAX_BYTES && !"mp4".equals(ext)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        byte[] bytes;
        try { bytes = file.getBytes(); } catch (IOException e) { throw new IllegalArgumentException("TRAINING_FILE_REJECTED"); }
        return verify(name, ext, bytes);
    }

    /** The content must be what the name says, and the file must be clean. */
    private Checked verify(String name, String ext, byte[] bytes) {
        if (!matches(ext, bytes)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        if (!virusScan.scan(bytes).clean()) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        return new Checked(bytes, name, ext, TYPES.get(ext), sha256(bytes));
    }

    /** A file kept in the records bucket for another part of Training (a form template, a file saved by the editor). */
    public record StoredFile(String name, String extension, String contentType, String sha256, int size, String provider, String path) {}

    /** Checks an uploaded file (type by content, size, malware) and stores it under the key; only the extensions listed are accepted. */
    public StoredFile storeUpload(MultipartFile file, String keyWithoutExtension, Set<String> extensions) {
        Checked checked = check(file);
        if (!extensions.contains(checked.extension())) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        FileStorageService.StorageWriteResult stored = write(keyWithoutExtension + "." + checked.extension(), checked);
        return new StoredFile(checked.name(), checked.extension(), checked.contentType(), checked.sha256(), checked.bytes().length, stored.provider(), stored.storedPath());
    }

    /** The same checks for bytes that came from the editor, not from an upload. */
    public StoredFile storeBytes(byte[] bytes, String name, String keyWithoutExtension, Set<String> extensions) {
        int dot = name.lastIndexOf('.');
        String ext = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES || !extensions.contains(ext)) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        Checked checked = verify(name, ext, bytes);
        FileStorageService.StorageWriteResult stored = write(keyWithoutExtension + "." + ext, checked);
        return new StoredFile(name, ext, checked.contentType(), checked.sha256(), bytes.length, stored.provider(), stored.storedPath());
    }

    /** The bytes of a stored file, after its SHA-256 is checked. */
    public byte[] readStored(String provider, String path, String sha256) {
        try {
            byte[] bytes = files.readReportArtifact(provider, path);
            if (!sha256(bytes).equals(sha256)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FILE_INTEGRITY_FAILED");
            return bytes;
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    /** The content must be what the name says: PDF, PNG, JPEG, or a ZIP package for the Office types. */
    private static boolean matches(String ext, byte[] b) {
        return switch (ext) {
            case "pdf" -> b.length > 5 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F';
            case "png" -> b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G';
            case "jpg", "jpeg" -> b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "docx", "xlsx", "pptx" -> b.length > 4 && b[0] == 'P' && b[1] == 'K' && b[2] == 3 && b[3] == 4;
            case "mp4" -> b.length > 12 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p';
            default -> false;
        };
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @SuppressWarnings("unused")
    private static byte[] utf8(String value) { return value.getBytes(StandardCharsets.UTF_8); }
}
