package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The library of Training Tests (APD.0009): tests and checklists designed once, so that a training activity can choose one instead of writing its own.
 * <ul>
 *   <li>Case 1 (QUESTIONS): single choice, multiple choice, true or false, essay. An essay is marked by hand on the paper.</li>
 *   <li>Case 2 (CHECKLIST): each line is ticked Correct or Incorrect; the key holds the expected one. The lines may be split in parts (one for each role) and a trainee does one part.
 *       Each line is one point and the pass mark is the one of Training Properties.</li>
 * </ul>
 * The name of an assessment only identifies it in the library; it is never written in the form. Choosing one in the tab Assessment of an activity writes its content into the Word form APD.0009
 * that is enabled in Training Properties (Assessment Forms): the exam file and the answer key of the activity, which the organizer can still open and change in the editor. Taking the choice off
 * removes those two files from the activity (they stay on record). The person who manages (training.assessment.manage: the assessments they created; training.assessment.manage_all: every one) writes a draft and sends it for approval; the person who approves
 * (training.assessment.approve), who is not the person who made, changed or sent it, signs it into Effective. A change is a new version. The key is seen only by the people who view, manage or approve,
 * and by the people who organize the activity.
 */
@Service
public class TrainingAssessmentLibraryService {
    public static final String TYPE = "TRAINING_ASSESSMENT";
    private static final String VIEW = "training.assessment.view";
    private static final String MANAGE = "training.assessment.manage";
    private static final String MANAGE_ALL = "training.assessment.manage_all";
    private static final String APPROVE = "training.assessment.approve";
    /** Whoever may see the library: the viewer, and the people who manage or approve (they need to see what they work on). */
    private static final String[] SEE = {VIEW, MANAGE, MANAGE_ALL, APPROVE};
    private static final Set<String> QUESTION_KINDS = Set.of("SINGLE", "MULTI", "TRUE_FALSE", "ESSAY");
    private static final String[] LETTERS = {"A", "B", "C", "D", "E", "F", "G", "H"};

    public record OptionDto(String text) {}
    /** {@code image}: a picture under the text of the question, as a data URL (PNG or JPEG); only a question of a test has one. */
    public record ItemDto(String kind, String prompt, List<OptionDto> options, List<String> correct, BigDecimal points, String modelAnswer, String optionLayout, Integer answerLines, String image, String section) {
        public ItemDto(String kind, String prompt, List<OptionDto> options, List<String> correct, BigDecimal points, String modelAnswer, String optionLayout, Integer answerLines, String image) {
            this(kind, prompt, options, correct, points, modelAnswer, optionLayout, answerLines, image, null);
        }

        public ItemDto(String kind, String prompt, List<OptionDto> options, List<String> correct, BigDecimal points, String modelAnswer, String optionLayout, Integer answerLines) {
            this(kind, prompt, options, correct, points, modelAnswer, optionLayout, answerLines, null);
        }

        public ItemDto(String kind, String prompt, List<OptionDto> options, List<String> correct, BigDecimal points, String modelAnswer) {
            this(kind, prompt, options, correct, points, modelAnswer, null, null, null);
        }
    }

    private static final int MAX_IMAGE_BYTES = 1_500_000;
    private static final java.util.regex.Pattern IMAGE = java.util.regex.Pattern.compile("^data:image/(png|jpeg);base64,([A-Za-z0-9+/]+=*)$");

    /** The picture of a question, checked by its content and not by its name: a PNG or a JPEG, not bigger than 1.5 MB. Null when there is none. */
    static String checkedImage(String kind, String image) {
        if (image == null || image.isBlank()) return null;
        if ("CHECK".equals(kind) || image.length() > MAX_IMAGE_BYTES * 4 / 3 + 64) throw new IllegalArgumentException("TRAINING_ASSESSMENT_IMAGE_INVALID");
        java.util.regex.Matcher m = IMAGE.matcher(image.trim());
        if (!m.matches()) throw new IllegalArgumentException("TRAINING_ASSESSMENT_IMAGE_INVALID");
        byte[] bytes;
        try {
            bytes = java.util.Base64.getDecoder().decode(m.group(2));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("TRAINING_ASSESSMENT_IMAGE_INVALID");
        }
        boolean png = bytes.length > 8 && (bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
        boolean jpeg = bytes.length > 3 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8;
        if (bytes.length > MAX_IMAGE_BYTES || !(m.group(1).equals("png") ? png : jpeg)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_IMAGE_INVALID");
        return image.trim();
    }
    public record SaveRequest(Integer version, String name, String kind, Integer durationMinutes, List<ItemDto> items, String essayNumbering, String instructions) {
        public SaveRequest(Integer version, String name, String kind, Integer durationMinutes, List<ItemDto> items) { this(version, name, kind, durationMinutes, items, null, null); }
        public SaveRequest(Integer version, String name, String kind, Integer durationMinutes, List<ItemDto> items, String essayNumbering) { this(version, name, kind, durationMinutes, items, essayNumbering, null); }
    }
    public record ApproveRequest(String signatureToken, String reason) {}
    public record ReasonRequest(String reason) {}
    /** The signature is needed for an effective assessment only. */
    public record ObsoleteRequest(String reason, String signatureToken) {}
    public record ChooseRequest(UUID assessmentId, UUID sessionId) {
        public ChooseRequest(UUID assessmentId) { this(assessmentId, null); }
    }

    /** The reason code for a command that would put an exam file or an answer key into an activity by any way other than choosing an approved assessment of the library. */
    public static final String LIBRARY_ONLY = "TRAINING_ASSESSMENT_FROM_LIBRARY_ONLY";
    /** What the editor shows now, saved or not: the paper is drawn from it. {@code key} draws the paper of the trainer, with the answers. */
    public record PreviewRequest(String name, String kind, Integer durationMinutes, List<ItemDto> items, boolean key, String code, String revisionNumber, Boolean sideBySide, String essayNumbering, String instructions) {
        public PreviewRequest(String name, String kind, Integer durationMinutes, List<ItemDto> items, boolean key, String code, String revisionNumber, Boolean sideBySide, String essayNumbering) {
            this(name, kind, durationMinutes, items, key, code, revisionNumber, sideBySide, essayNumbering, null);
        }
    }

    private final JdbcTemplate jdbc;
    private final TrainingShadow shadow;
    private final TrainingAccess access;
    private final TrainingStore store;
    private final ElectronicSignatureService signatures;
    private final AuditTrailService audit;
    private final ObjectMapper json;
    private final TrainingFileService files;
    private final com.eqms.service.OnlyOfficeDocumentEditService onlyOffice;
    private final TrainingPreviewMarking marking;

    /** The code of a record is made by the rule of Training Administration (Code Rules). */
    @org.springframework.beans.factory.annotation.Autowired
    private TrainingCodeService codes;

    public TrainingAssessmentLibraryService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, ElectronicSignatureService signatures, AuditTrailService audit, ObjectMapper json, TrainingFileService files, com.eqms.service.OnlyOfficeDocumentEditService onlyOffice, TrainingPreviewMarking marking, TrainingShadow shadow) {
        this.files = files;
        this.shadow = shadow;
        this.onlyOffice = onlyOffice;
        this.marking = marking;
        this.jdbc = jdbc;
        this.access = access;
        this.store = store;
        this.signatures = signatures;
        this.audit = audit;
        this.json = json;
    }

    private static String escape(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /** Who may create an assessment: a person who manages their own, or all of them. */
    private boolean designer(UserAccount actor) { return access.has(actor, MANAGE, MANAGE_ALL); }

    /** Who may change, obsolete a draft of, send for approval or give a new revision to ONE assessment: manage_all, or manage and the person created it. Managing never approves. */
    private boolean canManage(UserAccount actor, Object createdBy) {
        return access.has(actor, MANAGE_ALL) || (access.has(actor, MANAGE) && actor != null && actor.getId() != null && actor.getId().equals(createdBy));
    }

    private void requireCanManage(UserAccount actor, Map<String, Object> def) {
        if (!canManage(actor, def.get("created_by"))) throw new SecurityException(TrainingAccess.DENIED);
    }

    private boolean approver(UserAccount actor) { return access.has(actor, APPROVE); }

    // ------------------------------------------------------------------------------------------------------------------------------ the library

    /** The list: searched, filtered, sorted and paged here. Only the people who design or approve see it (it holds the keys). */
    /** The names of the people who last changed an assessment (each once, in order), for the filter of the list. */
    @Transactional(readOnly = true)
    public List<String> editors(UserAccount actor) {
        access.require(actor, SEE);
        return jdbc.queryForList("select distinct u.full_name from training_assessment_defs d join app_users u on u.id = d.updated_by where u.full_name is not null order by u.full_name", String.class);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> page(UserAccount actor, String search, String status, String kind, String sortBy, String sortDirection, int page, int limit) {
        return page(actor, search, status, kind, sortBy, sortDirection, page, limit, Map.of());
    }

    /** {@code more}: updatedBy (a name), updatedFrom and updatedTo (the Last Changed date range, yyyy-MM-dd, both days included), revision (an exact revision number). */
    @Transactional(readOnly = true)
    public Map<String, Object> page(UserAccount actor, String search, String status, String kind, String sortBy, String sortDirection, int page, int limit, Map<String, String> more) {
        access.require(actor, SEE);
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        if (search != null && !search.isBlank()) {
            String like = "%" + escape(search.trim().toLowerCase(Locale.ROOT)) + "%";
            where.append(" and (eqms_fold(d.code) like eqms_fold(?) escape '\\' or eqms_fold(d.name) like eqms_fold(?) escape '\\' or d.revision_number like ? escape '\\')");
            args.add(like); args.add(like); args.add(like);
        }
        TrainingListFilter extra = new TrainingListFilter().contains(more.get("updatedBy"), "u.full_name").equal("d.revision_number", more.get("revision"))
                .timeRange("d.updated_at", more.get("updatedFrom"), more.get("updatedTo"));
        where.append(extra.and());
        args.addAll(extra.args());
        if (status != null && Set.of("DRAFT", "PENDING_APPROVAL", "EFFECTIVE", "OBSOLETED").contains(status)) { where.append(" and d.status = ?"); args.add(status); }
        if (kind != null && Set.of("QUESTIONS", "CHECKLIST").contains(kind)) { where.append(" and d.kind = ?"); args.add(kind); }
        // What waits for this person: an assessment sent for approval that the person may approve, and did not make, change or send themselves (the Approve button's own rule).
        if ("true".equals(more.get("waitingForMe"))) {
            // or a test the person sent that was sent back to them
            String sentBack = "(d.status = 'DRAFT' and d.returned_to = ?)";
            if (!approver(actor)) where.append(" and ").append(sentBack);
            else {
                where.append(" and ((d.status = 'PENDING_APPROVAL' and d.created_by is distinct from ? and d.updated_by is distinct from ? and d.submitted_by is distinct from ?) or ").append(sentBack).append(")");
                args.add(actor.getId()); args.add(actor.getId()); args.add(actor.getId());
            }
            args.add(actor.getId());
        }
        String from = " from training_assessment_defs d join app_users u on u.id = d.updated_by left join app_users a on a.id = d.approved_by";
        Long total = jdbc.queryForObject("select count(*)" + from + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select d.id, d.created_by, d.code, d.version_no, d.revision_number, d.name, d.kind, d.status, d.created_at, d.updated_at, u.full_name as updated_by_name, d.approved_at, a.full_name as approved_by_name,
                   (select count(*) from training_activities t where t.assessment_def_id = d.id) as used_by_activities,
                   exists (select 1 from training_assessment_defs o where o.code = d.code and o.status in ('DRAFT', 'PENDING_APPROVAL')) as has_open,
                   (select count(*) from training_assessment_def_items i where i.def_id = d.id) as item_count,
                   case when d.kind = 'CHECKLIST' then null else (select coalesce(sum(i.points), 0) from training_assessment_def_items i where i.def_id = d.id) end as max_score
            """ + from + where + TrainingRows.orderBy(sortBy, sortDirection, Map.of("code", "d.code", "name", "d.name", "kind", "d.kind", "status", "d.status", "updatedAt", "d.updated_at", "updatedBy", "u.full_name", "revision", "d.version_no", "versionNo", "d.version_no", "itemCount", "item_count", "maxScore", "max_score"), "d.updated_at desc") + " limit ? offset ?", args.toArray());
        // what the menu of a row may offer, decided here
        boolean approve = approver(actor);
        for (Map<String, Object> row : rows) {
            Map<String, Object> actions = new LinkedHashMap<>();
            actions.put("view", true);
            boolean mine = canManage(actor, row.get("created_by"));
            actions.put("continueDraft", mine && "DRAFT".equals(row.get("status")));
            actions.put("review", approve && "PENDING_APPROVAL".equals(row.get("status")));
            // the same rule as the Obsolete button of the detail page (the server checks it again)
            actions.put("obsolete", (mine && "DRAFT".equals(row.get("status"))) || (approve && "EFFECTIVE".equals(row.get("status")) && !Boolean.TRUE.equals(row.remove("has_open"))));
            row.remove("has_open");
            // the same rule as the Submit for Approval button of the detail page: a draft with at least one question or line
            actions.put("submit", mine && "DRAFT".equals(row.get("status")) && row.get("item_count") instanceof Number n && n.longValue() > 0);
            row.put("actions", actions);
            row.remove("created_by");
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** What a person who organizes a training can choose from: the approved versions, with no key. */
    @Transactional(readOnly = true)
    public Map<String, Object> approved(UserAccount actor, String search, String kind) {
        access.require(actor, "training.activity.organize", VIEW, MANAGE, MANAGE_ALL, APPROVE);
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where d.status = 'EFFECTIVE'");
        if (search != null && !search.isBlank()) {
            String like = "%" + escape(search.trim().toLowerCase(Locale.ROOT)) + "%";
            where.append(" and (eqms_fold(d.code) like eqms_fold(?) escape '\\' or eqms_fold(d.name) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like);
        }
        if (kind != null && Set.of("QUESTIONS", "CHECKLIST").contains(kind)) { where.append(" and d.kind = ?"); args.add(kind); }
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select d.id, d.code, d.version_no, d.revision_number, d.name, d.kind, d.approved_at,
                   (select count(*) from training_assessment_def_items i where i.def_id = d.id) as item_count,
                   case when d.kind = 'CHECKLIST' then null else (select coalesce(sum(i.points), 0) from training_assessment_def_items i where i.def_id = d.id) end as max_score
              from training_assessment_defs d""" + where + " order by d.name, d.code limit 50", args.toArray());
        return Map.of("data", TrainingRows.camel(rows));
    }

    /**
     * The revisions of the assessment of {@code id} (every revision of the same Assessment Number), searched, sorted and paged here, as the revisions of a document are in Document Control.
     * {@code current} marks the one the person is looking at.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> revisions(UserAccount actor, UUID id, String search, String sortBy, String sortDirection, int page, int limit) {
        access.require(actor, SEE);
        Map<String, Object> def = row(id);
        List<Object> args = new ArrayList<>();
        args.add(def.get("code"));
        StringBuilder where = new StringBuilder(" where d.code = ?");
        if (search != null && !search.isBlank()) {
            String like = "%" + escape(search.trim().toLowerCase(Locale.ROOT)) + "%";
            where.append(" and (d.revision_number like ? escape '\\' or eqms_fold(d.name) like eqms_fold(?) escape '\\' or eqms_fold(u.full_name) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like); args.add(like);
        }
        String from = " from training_assessment_defs d join app_users u on u.id = d.created_by";
        Long total = jdbc.queryForObject("select count(*)" + from + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select d.id, d.revision_number, d.name, d.status, d.created_at, u.full_name as created_by_name, d.approved_at"
                + from + where + TrainingRows.orderBy(sortBy, sortDirection, Map.of("revisionNumber", "d.version_no", "created", "d.created_at", "openedBy", "u.full_name", "name", "d.name", "status", "d.status"), "d.version_no desc") + " limit ? offset ?", args.toArray());
        List<Map<String, Object>> data = TrainingRows.camel(rows);
        for (Map<String, Object> row : data) row.put("current", id.equals(row.get("id")));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", data);
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** The revision numbers, as a document's: a draft is (effective major).0.(patch + 1) and approving it makes the next major; 0.0.1 becomes 1.0.0 and 1.0.1 becomes 2.0.0. */
    static String approvedRevision(String draftRevision) {
        return (major(draftRevision) + 1) + ".0.0";
    }

    static String nextDraftRevision(String effectiveRevision) {
        return nextDraftRevision(effectiveRevision, List.of());
    }

    /** {@code used}: every revision number of the assessment. An obsoleted draft keeps its number, so the next draft takes the one after it. */
    static String nextDraftRevision(String effectiveRevision, List<String> used) {
        String prefix = major(effectiveRevision) + ".0.";
        int last = used.stream().filter(r -> r.startsWith(prefix)).mapToInt(r -> Integer.parseInt(r.substring(prefix.length()))).max().orElse(0);
        return prefix + (last + 1);
    }

    private static int major(String revision) {
        try {
            return Integer.parseInt(String.valueOf(revision).split("\\.")[0]);
        } catch (NumberFormatException e) {
            throw new IllegalStateException("TRAINING_ASSESSMENT_REVISION_INVALID");
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UserAccount actor, UUID id) {
        access.require(actor, SEE);
        return detail(actor, row(id));
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.authorization.EngineCapabilities engineCapabilities;

    /** The buttons follow the decision of the Hybrid engine (EngineCapabilities); the keys that name no action stay as the hints were. */
    private Map<String, Object> withEngine(UserAccount actor, Map<String, Object> row, Map<String, Object> caps) {
        return engineCapabilities == null ? caps : engineCapabilities.apply(actor, "TRAINING_ASSESSMENT", (UUID) row.get("id"), caps,
                Map.of("edit", "UPDATE", "obsolete", "OBSOLETE", "returnToDraft", "RETURN_TO_DRAFT", "approve", "APPROVE"), Map.of("submit", "SUBMIT", "upgradeRevision", "UPGRADE_REVISION"));
    }

    private Map<String, Object> detail(UserAccount actor, Map<String, Object> def) {
        UUID id = (UUID) def.get("id");
        Map<String, Object> out = TrainingRows.camel(def);
        List<Map<String, Object>> items = items(id);
        out.put("items", items);
        // A checklist has no score.
        out.put("maxScore", "CHECKLIST".equals(def.get("kind")) ? null : total(items));
        out.put("createdByName", name(def.get("created_by")));
        out.put("updatedByName", name(def.get("updated_by")));
        out.put("submittedByName", name(def.get("submitted_by")));
        out.put("durationMinutes", def.get("duration_minutes"));
        out.put("essayNumbering", def.get("essay_numbering"));
        out.put("instructions", def.get("instructions"));
        out.put("approvedByName", name(def.get("approved_by")));
        out.put("obsoletedByName", name(def.get("obsoleted_by")));
        Integer used = jdbc.queryForObject("select count(*) from training_activities where assessment_def_id = ?", Integer.class, id);
        out.put("usedByActivities", used == null ? 0 : used);
        String status = String.valueOf(def.get("status"));
        boolean draft = "DRAFT".equals(status);
        boolean pending = "PENDING_APPROVAL".equals(status);
        boolean open = openRevision(def.get("code"));
        boolean apart = !actor.getId().equals(def.get("created_by")) && !actor.getId().equals(def.get("updated_by")) && !actor.getId().equals(def.get("submitted_by"));
        Map<String, Object> caps = new LinkedHashMap<>();
        boolean mine = canManage(actor, def.get("created_by"));
        caps.put("edit", mine && draft);
        caps.put("obsolete", (mine && draft) || (approver(actor) && "EFFECTIVE".equals(status) && !open));
        caps.put("submit", mine && draft && !items.isEmpty());
        caps.put("returnToDraft", (mine || approver(actor)) && pending);
        caps.put("approve", approver(actor) && pending && apart);
        caps.put("upgradeRevision", mine && "EFFECTIVE".equals(status) && !open);
        out.put("capabilities", withEngine(actor, def, caps));
        out.put("workflow", TrainingWorkflows.assessment(status, def.get("approved_at") != null));
        // Why the approval is not offered to a person who may approve in general (shown instead of hiding the button without a word).
        out.put("approveBlocker", approver(actor) && pending && !apart ? TrainingApprovalService.SEGREGATION : null);
        return out;
    }

    private String name(Object userId) {
        return userId == null ? null : jdbc.queryForList("select full_name from app_users where id = ?", String.class, userId).stream().findFirst().orElse(null);
    }

    private List<Map<String, Object>> items(UUID defId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList("select item_no, kind, prompt, options::text as options, correct::text as correct, points, model_answer, option_layout, answer_lines, image, section_title from training_assessment_def_items where def_id = ? order by item_no", defId)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("no", r.get("item_no"));
            m.put("kind", r.get("kind"));
            m.put("prompt", r.get("prompt"));
            if (r.get("image") != null) m.put("image", r.get("image"));
            m.put("options", read(r.get("options")));
            m.put("correct", read(r.get("correct")));
            m.put("points", r.get("points"));
            m.put("modelAnswer", r.get("model_answer"));
            m.put("optionLayout", r.get("option_layout"));
            m.put("answerLines", r.get("answer_lines"));
            if (r.get("section_title") != null) m.put("section", r.get("section_title"));
            out.add(m);
        }
        return out;
    }

    private Object read(Object text) {
        try {
            return json.readValue(String.valueOf(text), Object.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("TRAINING_ASSESSMENT_INVALID", e);
        }
    }

    private static BigDecimal total(List<Map<String, Object>> items) {
        BigDecimal sum = BigDecimal.ZERO;
        for (Map<String, Object> i : items) sum = sum.add(new BigDecimal(String.valueOf(i.get("points"))));
        BigDecimal t = sum.setScale(2, RoundingMode.HALF_UP).stripTrailingZeros();
        return t.scale() < 0 ? t.setScale(0) : t;
    }

    private Map<String, Object> row(UUID id) {
        return jdbc.queryForList("select * from training_assessment_defs where id = ?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    private Map<String, Object> lock(UUID id) {
        return jdbc.queryForList("select * from training_assessment_defs where id = ? for update", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    /** The enabled form APD.0009 (Training Properties, Assessment Forms): the file the content is written into. */
    private byte[] enabledTemplate() {
        Map<String, Object> t = jdbc.queryForList("select * from training_form_templates where code = 'APD.0009' and status = 'ENABLED' order by activated_at desc limit 1").stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FORM_TEMPLATE_MISSING"));
        return files.readStored(String.valueOf(t.get("provider")), String.valueOf(t.get("stored_path")), String.valueOf(t.get("sha256")));
    }

    private byte[] toPdf(byte[] docx) {
        java.nio.file.Path temp = null;
        try {
            temp = java.nio.file.Files.createTempFile("training-assessment-preview-", ".docx");
            java.nio.file.Files.write(temp, docx);
            return onlyOffice.convertLocalFileToPdf(temp, temp.getFileName().toString());
        } catch (IllegalStateException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "TRAINING_PREVIEW_UNAVAILABLE");
        } catch (java.io.IOException e) {
            throw new IllegalStateException("TRAINING_PRINT_FAILED", e);
        } finally {
            if (temp != null) {
                try { java.nio.file.Files.deleteIfExists(temp); } catch (java.io.IOException ignored) { /* a temporary file */ }
            }
        }
    }

    /**
     * The form as the activity would get it, made from what the person has in the editor (saved or not) and the enabled form APD.0009, as a PDF. The training topic is written as it is
     * when the activity chooses it; here it is a sample line. It is a view only: nothing is stored. With {@code key} it is the trainer's copy with the answers.
     */
    @Transactional(readOnly = true)
    public byte[] preview(UserAccount actor, PreviewRequest request) {
        access.require(actor, SEE);
        if (request == null || request.name() == null || request.name().isBlank()) throw new IllegalArgumentException("TRAINING_ASSESSMENT_TITLE_REQUIRED");
        if (request.kind() == null || !Set.of("QUESTIONS", "CHECKLIST").contains(request.kind())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        List<Map<String, Object>> items = normalize(request.kind(), request.items());
        if (request.durationMinutes() != null && (request.durationMinutes() < 1 || request.durationMinutes() > 480)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        boolean checklist = "CHECKLIST".equals(request.kind());
        byte[] template = enabledTemplate();
        // a view: it carries the watermark of the preview settings
        if (Boolean.TRUE.equals(request.sideBySide())) {
            // the test paper and the paper with the answer key in one file, page beside page: the viewer scrolls and zooms them together
            byte[] paper = toPdf(TrainingAssessmentForm.build(template, new TrainingAssessmentForm.Content(items, checklist, false, List.of(), null, null, request.durationMinutes(), restart(request.essayNumbering()), instructions(request.kind(), request.instructions()))));
            byte[] key = toPdf(TrainingAssessmentForm.build(template, new TrainingAssessmentForm.Content(items, checklist, true, List.of(), null, null, request.durationMinutes(), restart(request.essayNumbering()), instructions(request.kind(), request.instructions()))));
            return marking.mark(TrainingPdfSideBySide.join(paper, key), actor);
        }
        return marking.mark(toPdf(TrainingAssessmentForm.build(template, new TrainingAssessmentForm.Content(items, checklist, request.key(), List.of(), null, null, request.durationMinutes(), restart(request.essayNumbering()), instructions(request.kind(), request.instructions())))), actor);
    }

    // ------------------------------------------------------------------------------------------------------------------------------ design

    /** The items as they are stored: the options get their letters, a true or false its two answers, a checklist line its expected tick. Anything else is refused with a stable code. */
    static List<Map<String, Object>> normalize(String kind, List<ItemDto> items) {
        if (items == null || items.isEmpty()) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEMS_REQUIRED");
        if (items.size() > 200) throw new IllegalArgumentException("TRAINING_ASSESSMENT_TOO_LARGE");
        boolean checklist = "CHECKLIST".equals(kind);
        List<Map<String, Object>> out = new ArrayList<>();
        int no = 1;
        for (ItemDto it : items) {
            if (it == null || it.kind() == null || it.prompt() == null || it.prompt().isBlank() || it.prompt().length() > 2000) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
            if (checklist ? !"CHECK".equals(it.kind()) : !QUESTION_KINDS.contains(it.kind())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
            // A checklist has no score: its lines carry no points of their own (stored as 1 only because a row needs a value).
            BigDecimal points = checklist || it.points() == null ? BigDecimal.ONE : it.points().setScale(2, RoundingMode.HALF_UP);
            if (points.signum() <= 0 || points.compareTo(BigDecimal.valueOf(100)) > 0) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
            List<Map<String, String>> options = new ArrayList<>();
            List<String> correct = new ArrayList<>();
            String model = null;
            Integer lines = null;
            // How the answers are laid out in the form: one under the other, or in two columns (only for the questions with answers to choose from).
            String layout = "TWO_COLUMNS".equals(it.optionLayout()) && Set.of("SINGLE", "MULTI", "TRUE_FALSE").contains(it.kind()) ? "TWO_COLUMNS" : "VERTICAL";
            switch (it.kind()) {
                case "SINGLE", "MULTI" -> {
                    List<OptionDto> given = it.options() == null ? List.of() : it.options();
                    if (given.size() < 2 || given.size() > LETTERS.length) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    for (int i = 0; i < given.size(); i++) {
                        String text = given.get(i) == null ? null : given.get(i).text();
                        if (text == null || text.isBlank() || text.length() > 500) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                        options.add(Map.of("id", LETTERS[i], "text", text.trim()));
                    }
                    Set<String> valid = new java.util.HashSet<>();
                    for (Map<String, String> o : options) valid.add(o.get("id"));
                    List<String> picked = it.correct() == null ? List.of() : it.correct().stream().distinct().toList();
                    if (picked.isEmpty() || !valid.containsAll(picked) || ("SINGLE".equals(it.kind()) && picked.size() != 1)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    correct.addAll(picked);
                }
                case "TRUE_FALSE" -> {
                    options.add(Map.of("id", "A", "text", "True / Đúng"));
                    options.add(Map.of("id", "B", "text", "False / Sai"));
                    if (it.correct() == null || it.correct().size() != 1 || !Set.of("A", "B").contains(it.correct().getFirst())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    correct.add(it.correct().getFirst());
                }
                case "ESSAY" -> {
                    if (it.modelAnswer() != null && it.modelAnswer().length() > 4000) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    model = it.modelAnswer() == null || it.modelAnswer().isBlank() ? null : it.modelAnswer().trim();
                    // The ruled lines the trainee writes on: the number is chosen by the author of the question.
                    if (it.answerLines() != null && (it.answerLines() < 1 || it.answerLines() > 30)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    lines = it.answerLines();
                }
                default -> { // CHECK
                    if (it.correct() == null || it.correct().size() != 1 || !Set.of("CORRECT", "INCORRECT").contains(it.correct().getFirst())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
                    correct.add(it.correct().getFirst());
                }
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("no", no++);
            m.put("kind", it.kind());
            m.put("prompt", it.prompt().trim());
            m.put("options", options);
            m.put("correct", correct);
            m.put("points", points);
            m.put("modelAnswer", model);
            m.put("optionLayout", layout);
            m.put("answerLines", lines);
            m.put("image", checkedImage(it.kind(), it.image()));
            String section = checklist && it.section() != null && !it.section().isBlank() ? it.section().trim() : null;
            if (section != null && section.length() > 200) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
            if (section != null) m.put("section", section);
            out.add(m);
        }
        checkSections(out);
        return out;
    }

    /** The parts of a checklist: every line is in a part or none is, and the lines of a part follow each other (a title names one part only). */
    private static void checkSections(List<Map<String, Object>> items) {
        long inParts = items.stream().filter(m -> m.get("section") != null).count();
        if (inParts == 0) return;
        if (inParts != items.size()) throw new IllegalArgumentException("TRAINING_ASSESSMENT_PART_INCOMPLETE");
        Set<Object> closed = new java.util.HashSet<>();
        Object current = null;
        for (Map<String, Object> m : items) {
            Object section = m.get("section");
            if (section.equals(current)) continue;
            if (!closed.add(section)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_PART_DUPLICATE");
            current = section;
        }
    }

    /** The instructions printed above the lines of a checklist; null for a test. */
    private static String instructions(String kind, String text) {
        if (!"CHECKLIST".equals(kind) || text == null || text.isBlank()) return null;
        if (text.length() > 2000) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        return text.trim();
    }

    private void checkHeader(SaveRequest request) {
        if (request == null || request.name() == null || request.name().isBlank() || request.name().length() > 255) throw new IllegalArgumentException("TRAINING_ASSESSMENT_TITLE_REQUIRED");
        if (request.durationMinutes() != null && (request.durationMinutes() < 1 || request.durationMinutes() > 480)) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        if (request.kind() == null || !Set.of("QUESTIONS", "CHECKLIST").contains(request.kind())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        if (request.essayNumbering() != null && !Set.of("CONTINUE", "RESTART").contains(request.essayNumbering())) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
    }

    private static boolean restart(String essayNumbering) { return "RESTART".equals(essayNumbering); }

    private void writeItems(UUID defId, List<Map<String, Object>> items) {
        for (Map<String, Object> m : items) {
            try {
                jdbc.update("insert into training_assessment_def_items(id, def_id, item_no, kind, prompt, options, correct, points, model_answer, option_layout, answer_lines, image, section_title) values (?,?,?,?,?,?::jsonb,?::jsonb,?,?,?,?,?,?)",
                        UUID.randomUUID(), defId, m.get("no"), m.get("kind"), m.get("prompt"), json.writeValueAsString(m.get("options")), json.writeValueAsString(m.get("correct")), m.get("points"), m.get("modelAnswer"), m.get("optionLayout"), m.get("answerLines"), m.get("image"), m.get("section"));
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("TRAINING_ASSESSMENT_INVALID", e);
            }
        }
    }

    @Transactional
    public Map<String, Object> create(UserAccount actor, SaveRequest request) {
        access.require(actor, MANAGE, MANAGE_ALL);
        checkHeader(request);
        List<Map<String, Object>> items = normalize(request.kind(), request.items());
        UUID id = UUID.randomUUID();
        String code = codes.next(TrainingCodeService.ASSESSMENT, null, java.time.LocalDate.now().getYear(),
                candidate -> Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from training_assessment_defs where code = ?)", Boolean.class, candidate)));
        jdbc.update("insert into training_assessment_defs(id, code, version_no, revision_number, name, kind, duration_minutes, essay_numbering, created_by, updated_by, instructions) values (?,?,1,'0.0.1',?,?,?,?,?,?,?)",
                id, code, request.name().trim(), request.kind(), request.durationMinutes(), restart(request.essayNumbering()) ? "RESTART" : "CONTINUE", actor.getId(), actor.getId(), instructions(request.kind(), request.instructions()));
        writeItems(id, items);
        audit.logAs(actor, TYPE, code + " 0.0.1", id, "TRAINING_ASSESSMENT_CREATED", null, "DRAFT", code + " 0.0.1: " + request.name().trim() + " (" + items.size() + " item(s))",
                com.eqms.util.AuditChanges.diff(null, recorded(id)));
        return detail(actor, row(id));
    }

    @Transactional
    public Map<String, Object> update(UserAccount actor, UUID id, SaveRequest request) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "UPDATE", true, () -> updateInner(actor, id, request));
    }

    private Map<String, Object> updateInner(UserAccount actor, UUID id, SaveRequest request) {
        // who may do this (permission, and for the approval a person other than the author, the updater and the submitter) is decided by the Hybrid engine (TrainingShadow, TRAINING_ASSESSMENT)
        Map<String, Object> def = lock(id);
        requireCanManage(actor, def);
        if (!"DRAFT".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_DRAFT");
        if (request == null || request.version() == null || request.version().intValue() != ((Number) def.get("version")).intValue()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_VERSION_CHANGED");
        checkHeader(request);
        if (!request.kind().equals(def.get("kind"))) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEM_INVALID");
        List<Map<String, Object>> items = normalize(request.kind(), request.items());
        Map<String, Object> before = detail(actor, row(id));
        jdbc.update("update training_assessment_defs set name = ?, duration_minutes = ?, essay_numbering = ?, instructions = ?, updated_by = ?, updated_at = now(), version = version + 1 where id = ?",
                request.name().trim(), request.durationMinutes(), restart(request.essayNumbering()) ? "RESTART" : "CONTINUE", instructions(request.kind(), request.instructions()), actor.getId(), id);
        jdbc.update("delete from training_assessment_def_items where def_id = ?", id);
        writeItems(id, items);
        audit.logAs(actor, TYPE, def.get("code") + " " + def.get("revision_number"), id, "TRAINING_ASSESSMENT_UPDATED", "DRAFT", "DRAFT", def.get("code") + " " + def.get("revision_number") + ": " + items.size() + " item(s), total " + total(items) + " point(s)",
                com.eqms.util.AuditChanges.diff(before, detail(actor, row(id))));
        return detail(actor, row(id));
    }

    /** What a draft holds, for the Audit Trail entry of its creation or deletion: the header and the text of its questions. */
    private Map<String, Object> recorded(UUID id) {
        Map<String, Object> values = new LinkedHashMap<>(jdbc.queryForMap("select name, kind, duration_minutes, essay_numbering, instructions from training_assessment_defs where id = ?", id));
        values.put("items", jdbc.queryForList("select coalesce(section_title || ': ', '') || prompt from training_assessment_def_items where def_id = ? order by item_no", String.class, id));
        return values;
    }

    /**
     * An assessment is never deleted. A draft that is not wanted any more is obsoleted by who may manage it; an effective one, with no draft or pending revision of its number, by who may approve,
     * with a signature. Its number and revision stay used.
     */
    @Transactional
    public Map<String, Object> obsolete(UserAccount actor, UUID id, ObsoleteRequest request) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "OBSOLETE", true, () -> obsoleteInner(actor, id, request));
    }

    private Map<String, Object> obsoleteInner(UserAccount actor, UUID id, ObsoleteRequest request) {
        Map<String, Object> def = lock(id);
        String status = String.valueOf(def.get("status"));
        boolean effective = "EFFECTIVE".equals(status);
        if (!effective && !"DRAFT".equals(status)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_CANNOT_OBSOLETE");
        if (!effective) requireCanManage(actor, def);
        else if (!approver(actor)) throw new SecurityException(TrainingAccess.DENIED);
        if (effective && openRevision(def.get("code"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_CANNOT_OBSOLETE");
        if (request == null || request.reason() == null || request.reason().isBlank() || request.reason().length() > 2000) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        String label = def.get("code") + " " + def.get("revision_number");
        String reason = request.reason().trim();
        UUID signature = null;
        if (effective) {
            if (request.signatureToken() == null || request.signatureToken().isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
            signature = signatures.createEntitySignature(TYPE, id, label, actor, request.signatureToken(), "TRAINING_ASSESSMENT_OBSOLETED", reason, null, null, null).getId();
        }
        jdbc.update("update training_assessment_defs set status = 'OBSOLETED', obsoleted_by = ?, obsoleted_at = now(), obsolete_reason = ?, obsolete_signature_id = ?, version = version + 1 where id = ?",
                actor.getId(), reason, signature, id);
        audit.logAs(actor, TYPE, label, id, "TRAINING_ASSESSMENT_OBSOLETED", status, "OBSOLETED", label + ": " + reason,
                List.of(TrainingStore.change("Reason for Obsoleting", null, reason)));
        return detail(actor, row(id));
    }

    /** A draft or pending revision of this number. */
    private boolean openRevision(Object code) {
        Integer count = jdbc.queryForObject("select count(*) from training_assessment_defs where code = ? and status in ('DRAFT', 'PENDING_APPROVAL')", Integer.class, code);
        return count != null && count > 0;
    }

    /** The designer sends the draft for approval; it can no longer be changed until it is returned. */
    @Transactional
    public Map<String, Object> submit(UserAccount actor, UUID id) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "SUBMIT", true, () -> submitInner(actor, id));
    }

    private Map<String, Object> submitInner(UserAccount actor, UUID id) {
        // who may do this (permission, and for the approval a person other than the author, the updater and the submitter) is decided by the Hybrid engine (TrainingShadow, TRAINING_ASSESSMENT)
        Map<String, Object> def = lock(id);
        requireCanManage(actor, def);
        if (!"DRAFT".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_DRAFT");
        Integer count = jdbc.queryForObject("select count(*) from training_assessment_def_items where def_id = ?", Integer.class, id);
        if (count == null || count == 0) throw new IllegalArgumentException("TRAINING_ASSESSMENT_ITEMS_REQUIRED");
        jdbc.update("update training_assessment_defs set status = 'PENDING_APPROVAL', submitted_by = ?, submitted_at = now(), returned_to = null, version = version + 1 where id = ?", actor.getId(), id);
        audit.logAs(actor, TYPE, def.get("code") + " " + def.get("revision_number"), id, "TRAINING_ASSESSMENT_SUBMITTED", "DRAFT", "PENDING_APPROVAL", def.get("code") + " " + def.get("revision_number") + ": " + def.get("name"));
        return detail(actor, row(id));
    }

    /** The approver, or the designer, takes it back to a draft with a reason (for example a mistake in a question). */
    @Transactional
    public Map<String, Object> returnToDraft(UserAccount actor, UUID id, ReasonRequest request) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "RETURN_TO_DRAFT", true, () -> returnToDraftInner(actor, id, request));
    }

    private Map<String, Object> returnToDraftInner(UserAccount actor, UUID id, ReasonRequest request) {
        // who may do this (permission, and for the approval a person other than the author, the updater and the submitter) is decided by the Hybrid engine (TrainingShadow, TRAINING_ASSESSMENT)
        Map<String, Object> def = lock(id);
        if (!"PENDING_APPROVAL".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_PENDING");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        // taken back by the person who sent it, it does not wait for them as something sent back
        jdbc.update("update training_assessment_defs set status = 'DRAFT', returned_to = nullif(submitted_by, ?), submitted_by = null, submitted_at = null, version = version + 1 where id = ?", actor.getId(), id);
        audit.logAs(actor, TYPE, def.get("code") + " " + def.get("revision_number"), id, "TRAINING_ASSESSMENT_RETURNED", "PENDING_APPROVAL", "DRAFT", def.get("code") + " " + def.get("revision_number") + ": " + request.reason().trim(),
                List.of(TrainingStore.change("Reason for Returning", null, request.reason().trim())));
        return detail(actor, row(id));
    }

    /** The approval: a person who holds the approval permission and is not the one who made, changed or submitted the draft, with a signature. The earlier effective version of the code is replaced. */
    @Transactional
    public Map<String, Object> approve(UserAccount actor, UUID id, ApproveRequest request) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "APPROVE", true, () -> approveInner(actor, id, request));
    }

    private Map<String, Object> approveInner(UserAccount actor, UUID id, ApproveRequest request) {
        // who may do this (permission, and for the approval a person other than the author, the updater and the submitter) is decided by the Hybrid engine (TrainingShadow, TRAINING_ASSESSMENT)
        Map<String, Object> def = lock(id);
        if (!"PENDING_APPROVAL".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_PENDING");
        if (request == null || request.signatureToken() == null || request.signatureToken().isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        String approvedRevision = approvedRevision(String.valueOf(def.get("revision_number")));
        String label = def.get("code") + " " + approvedRevision;
        String reason = request.reason() == null || request.reason().isBlank() ? "Training Management: assessment approved" : request.reason().trim();
        UUID signature = signatures.createEntitySignature(TYPE, id, label, actor, request.signatureToken(), "TRAINING_ASSESSMENT_APPROVED", reason, null, null, null).getId();
        jdbc.update("update training_assessment_defs set status = 'OBSOLETED', obsoleted_by = ?, obsoleted_at = now(), obsolete_reason = ? where code = ? and status = 'EFFECTIVE'",
                actor.getId(), "Replaced by revision " + approvedRevision, def.get("code"));
        jdbc.update("update training_assessment_defs set status = 'EFFECTIVE', revision_number = ?, approved_by = ?, approved_at = now(), approval_signature_id = ?, version = version + 1 where id = ?", approvedRevision, actor.getId(), signature, id);
        audit.logAs(actor, TYPE, label, id, "TRAINING_ASSESSMENT_APPROVED", "PENDING_APPROVAL", "EFFECTIVE", label + ": " + def.get("name"));
        return detail(actor, row(id));
    }

    /** A change to an effective assessment is a new draft version of the same code. */
    @Transactional
    public Map<String, Object> upgradeRevision(UserAccount actor, UUID id) {
        return shadow.around(actor, "TRAINING_ASSESSMENT", id, "UPGRADE_REVISION", true, () -> upgradeRevisionInner(actor, id));
    }

    private Map<String, Object> upgradeRevisionInner(UserAccount actor, UUID id) {
        // who may do this (permission, and for the approval a person other than the author, the updater and the submitter) is decided by the Hybrid engine (TrainingShadow, TRAINING_ASSESSMENT)
        Map<String, Object> def = lock(id);
        requireCanManage(actor, def);
        if (!"EFFECTIVE".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_APPROVED");
        Integer drafts = jdbc.queryForObject("select count(*) from training_assessment_defs where code = ? and status in ('DRAFT', 'PENDING_APPROVAL')", Integer.class, def.get("code"));
        if (drafts != null && drafts > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_DRAFT_EXISTS");
        Integer next = jdbc.queryForObject("select max(version_no) + 1 from training_assessment_defs where code = ?", Integer.class, def.get("code"));
        UUID created = UUID.randomUUID();
        String draftRevision = nextDraftRevision(String.valueOf(def.get("revision_number")),
                jdbc.queryForList("select revision_number from training_assessment_defs where code = ?", String.class, def.get("code")));
        jdbc.update("insert into training_assessment_defs(id, code, version_no, revision_number, name, kind, duration_minutes, essay_numbering, created_by, updated_by, instructions) values (?,?,?,?,?,?,?,?,?,?,?)",
                created, def.get("code"), next, draftRevision, def.get("name"), def.get("kind"), def.get("duration_minutes"), def.get("essay_numbering"), actor.getId(), actor.getId(), def.get("instructions"));
        jdbc.update("""
            insert into training_assessment_def_items(id, def_id, item_no, kind, prompt, options, correct, points, model_answer, option_layout, answer_lines, image, section_title)
            select gen_random_uuid(), ?, item_no, kind, prompt, options, correct, points, model_answer, option_layout, answer_lines, image, section_title from training_assessment_def_items where def_id = ?
            """, created, id);
        audit.logAs(actor, TYPE, def.get("code") + " " + draftRevision, created, "TRAINING_ASSESSMENT_NEW_VERSION", "EFFECTIVE", "DRAFT", def.get("code") + " " + draftRevision + " from " + def.get("revision_number"),
                List.of(TrainingStore.change("Revision", def.get("revision_number"), draftRevision)));
        return detail(actor, row(created));
    }

    // ------------------------------------------------------------------------------------------------------------------------------ an activity chooses one

    private boolean contentLocked(UUID activityId) {
        Integer count = jdbc.queryForObject("select count(*) from training_active_confirmations where activity_id=? and kind in ('CONTENT_REVIEWED','CONTENT_APPROVED')", Integer.class, activityId);
        return count != null && count > 0;
    }

    private Map<String, Object> lockedForContent(UserAccount actor, UUID activityId) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        if (!"PLANNED".equals(String.valueOf(activity.get("status")))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        // The reviewer signs the content as it is: it is chosen before the review, like a file is uploaded before it.
        if (contentLocked(activityId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        if ("EXTERNAL".equals(activity.get("kind"))) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
        return activity;
    }

    /** The topics of the training as the activity says them: the topics of its sessions (General Information and Sessions), else its title. */
    private List<String> topicsOf(Map<String, Object> activity) {
        List<String> topics = jdbc.queryForList("""
            select distinct coalesce(nullif(trim(st.topic_text), ''), st.document_number) from training_session_topics st join training_sessions s on s.id = st.session_id
             where s.activity_id = ? and s.status <> 'CANCELLED'
            """, String.class, activity.get("id")).stream().filter(t -> t != null && !t.isBlank()).sorted().toList();
        return topics.isEmpty() ? List.of(String.valueOf(activity.get("training_topics"))) : topics;
    }

    /** The topics of one session (for the form of that session); the topics of the activity when it has none. */
    private List<String> topicsOfSession(UUID sessionId, Map<String, Object> activity) {
        List<String> topics = jdbc.queryForList("select coalesce(nullif(trim(topic_text), ''), document_number) from training_session_topics where session_id = ? order by topic_text", String.class, sessionId)
                .stream().filter(t -> t != null && !t.isBlank()).toList();
        return topics.isEmpty() ? topicsOf(activity) : topics;
    }

    /**
     * Which box of "Training type" is ticked: a training for people who failed is a re-training; a make-up for people who were absent is the same training done later, so it ticks the
     * box of the original activity ({@code parent_kind}); otherwise the kind of the activity (owner 2026-12-15, Q11).
     */
    static String trainingTypeOf(Map<String, Object> activity) {
        boolean supplementary = activity.get("parent_activity_id") != null;
        if (supplementary && !"ABSENT_MAKEUP".equals(activity.get("kind_reason"))) return "RETRAINING";
        return switch (String.valueOf(activity.get(supplementary ? "parent_kind" : "kind"))) {
            case "INITIAL" -> "INITIAL";
            case "PERIODIC" -> "PERIODIC";
            case "UNPLANNED" -> "UNPLANNED";
            default -> null;
        };
    }

    private static String safe(String value) {
        return value.replaceAll("[^A-Za-z0-9._ -]", "-");
    }

    /** A file of the activity for a purpose; the one that was there stays on record, marked as replaced. */
    private void putMaterial(UserAccount actor, UUID activityId, UUID sessionId, String purpose, String name, byte[] bytes, String why) {
        UUID id = UUID.randomUUID();
        TrainingFileService.StoredFile stored = files.storeBytes(bytes, name, "training/materials/" + activityId + "/" + id, Set.of("docx"));
        jdbc.update("insert into training_materials(id, activity_id, session_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,?,?,?,?,?,?,?,?,?)",
                id, activityId, sessionId, stored.name(), purpose, stored.name(), stored.provider(), stored.path(), stored.contentType(), stored.size(), stored.sha256(), actor.getId());
        // the file that was there for the same scope (this session, or every session) stays on record, marked as replaced
        jdbc.update("update training_materials set removed_at = now(), removed_by = ?, remove_reason = ? where activity_id = ? and purpose = ? and removed_at is null and id <> ? and session_id is not distinct from ?", actor.getId(), why, activityId, purpose, id, sessionId);
    }

    /**
     * The activity takes an effective assessment of the library: its content is written into the enabled form APD.0009 (the topic from the activity, the questions or the checklist), once as the
     * exam file and once, with the key, as the answer key. Both are Word files in the tab Assessment, which the organizer can open and change in the editor like any other.
     */
    @Transactional
    public void choose(UserAccount actor, UUID activityId, ChooseRequest request) {
        Map<String, Object> activity = lockedForContent(actor, activityId);
        if (request == null || request.assessmentId() == null) throw new IllegalArgumentException("TRAINING_ASSESSMENT_REQUIRED");
        Map<String, Object> def = row(request.assessmentId());
        if (!"EFFECTIVE".equals(def.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_APPROVED");
        boolean checklist = "CHECKLIST".equals(def.get("kind"));
        // For one session (the assessment of that session) or, with no session, for every session of the activity that is assessed in this way
        UUID forSession = request.sessionId();
        Integer matching = forSession == null
                ? jdbc.queryForObject("select count(*) from training_sessions where activity_id = ? and status <> 'CANCELLED' and assessment_method = ?", Integer.class, activityId, checklist ? "CHECKLIST" : "TEST")
                : jdbc.queryForObject("select count(*) from training_sessions where id = ? and activity_id = ? and status <> 'CANCELLED' and assessment_method = ?", Integer.class, forSession, activityId, checklist ? "CHECKLIST" : "TEST");
        if (matching == null || matching == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_KIND_MISMATCH");
        List<Map<String, Object>> items = items((UUID) def.get("id"));
        byte[] template = enabledTemplate();
        // what is known for the whole activity is written in the form now; the fields of each trainee when the copies are printed
        Integer minutes = (Integer) def.get("duration_minutes");
        List<String> topics = forSession == null ? topicsOf(activity) : topicsOfSession(forSession, activity);
        String number = String.valueOf(activity.get("training_number"));
        Map<String, Object> forType = new java.util.HashMap<>(activity);
        if (activity.get("parent_activity_id") != null) {
            forType.put("parent_kind", jdbc.queryForList("select kind from training_activities where id = ?", String.class, activity.get("parent_activity_id")).stream().findFirst().orElse(null));
        }
        String type = trainingTypeOf(forType);
        byte[] exam = TrainingAssessmentForm.build(template, new TrainingAssessmentForm.Content(items, checklist, false, topics, number, type, minutes, restart((String) def.get("essay_numbering")), (String) def.get("instructions")));
        byte[] key = TrainingAssessmentForm.build(template, new TrainingAssessmentForm.Content(items, checklist, true, topics, number, type, minutes, restart((String) def.get("essay_numbering")), (String) def.get("instructions")));
        String label = def.get("code") + " " + def.get("revision_number");
        String fileNumber = safe(number);
        String scope = forSession == null ? "" : " S" + jdbc.queryForObject("select session_no from training_sessions where id = ?", Integer.class, forSession);
        putMaterial(actor, activityId, forSession, "EXAM", "APD.0009 - " + fileNumber + scope.replace(" ", "-") + ".docx", exam, "Replaced by the assessment " + label + " of the library");
        putMaterial(actor, activityId, forSession, "ANSWER_KEY", "Answer key - " + fileNumber + scope.replace(" ", "-") + ".docx", key, "Replaced by the assessment " + label + " of the library");
        if (forSession != null) {
            jdbc.update("""
                insert into training_session_assessments(session_id, assessment_def_id, def_code, def_version, def_revision, name, kind, max_score, chosen_by, chosen_at) values (?,?,?,?,?,?,?,?,?, now())
                on conflict (session_id) do update set assessment_def_id = excluded.assessment_def_id, def_code = excluded.def_code, def_version = excluded.def_version, def_revision = excluded.def_revision,
                    name = excluded.name, kind = excluded.kind, max_score = excluded.max_score, chosen_by = excluded.chosen_by, chosen_at = now()
                """, forSession, def.get("id"), def.get("code"), def.get("version_no"), def.get("revision_number"), def.get("name"), def.get("kind"), checklist ? null : total(items), actor.getId());
        }
        String before = activity.get("assessment_def_code") == null ? null : activity.get("assessment_def_code") + " " + activity.get("assessment_def_revision");
        jdbc.update("update training_activities set assessment_def_id = ?, assessment_def_code = ?, assessment_def_version = ?, assessment_def_revision = ?, assessment_name = ?, assessment_kind = ?, assessment_max_score = ?, assessment_chosen_by = ?, assessment_chosen_at = now(), version = version + 1, updated_at = now() where id = ?",
                def.get("id"), def.get("code"), def.get("version_no"), def.get("revision_number"), def.get("name"), def.get("kind"), checklist ? null : total(items), actor.getId(), activityId);
        store.auditActivity(actor, activity, "TRAINING_ASSESSMENT_CHOSEN", before, label, def.get("name") + ": " + items.size() + " item(s)" + (checklist ? ", no score" : ", total " + total(items) + " point(s)")
                + ", written into the form APD.0009 as the exam file and the answer key",
                java.util.List.of(com.eqms.util.AuditChanges.of("Assessment", before, label), com.eqms.util.AuditChanges.of("Items",null,items.size())));
    }

    /** Takes the choice off: the two files that were made from the assessment are marked removed (they stay on record); the organizer may then write or upload another. */
    @Transactional
    public void clear(UserAccount actor, UUID activityId) {
        clear(actor, activityId, null);
    }

    @Transactional
    public void clear(UserAccount actor, UUID activityId, UUID sessionId) {
        Map<String, Object> activity = lockedForContent(actor, activityId);
        if (sessionId != null) {
            // one session: its own two files and its row; the activity keeps what the other sessions chose
            Integer had = jdbc.queryForObject("select count(*) from training_session_assessments where session_id = ?", Integer.class, sessionId);
            if (had == null || had == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_CHOSEN");
            jdbc.update("update training_materials set removed_at = now(), removed_by = ?, remove_reason = ? where activity_id = ? and session_id = ? and purpose in ('EXAM', 'ANSWER_KEY') and removed_at is null",
                    actor.getId(), "The assessment of the library was taken off this session", activityId, sessionId);
            List<String> chosen = jdbc.queryForList("select def_code || ' ' || coalesce(def_revision, '') from training_session_assessments where session_id = ?", String.class, sessionId);
            jdbc.update("delete from training_session_assessments where session_id = ?", sessionId);
            store.auditActivity(actor, activity, "TRAINING_ASSESSMENT_REMOVED", null, null, "The exam file and the answer key of a session were removed",
                    List.of(TrainingStore.change("Session Assessment", String.join(", ", chosen), null)));
            return;
        }
        if (activity.get("assessment_def_id") == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ASSESSMENT_NOT_CHOSEN");
        String label = activity.get("assessment_def_code") + " " + activity.get("assessment_def_revision");
        jdbc.update("update training_materials set removed_at = now(), removed_by = ?, remove_reason = ? where activity_id = ? and purpose in ('EXAM', 'ANSWER_KEY') and removed_at is null",
                actor.getId(), "The assessment " + label + " of the library was taken off", activityId);
        jdbc.update("update training_activities set assessment_def_id = null, assessment_def_code = null, assessment_def_version = null, assessment_def_revision = null, assessment_name = null, assessment_kind = null, assessment_max_score = null, assessment_chosen_by = null, assessment_chosen_at = null, version = version + 1, updated_at = now() where id = ?", activityId);
        store.auditActivity(actor, activity, "TRAINING_ASSESSMENT_REMOVED", null, null, "The exam file and the answer key made from it were removed from the activity",
                List.of(TrainingStore.change("Assessment", label, null)));
    }
}
