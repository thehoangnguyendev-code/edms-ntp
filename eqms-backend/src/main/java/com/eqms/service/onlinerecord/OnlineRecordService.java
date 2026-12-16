package com.eqms.service.onlinerecord;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ClamAvScanService;
import com.eqms.auth.CurrentUserService;
import com.eqms.service.FileStorageService;
import com.eqms.service.NotificationDispatcher;
import com.eqms.service.OnlyOfficeDocumentEditService;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.SecurityChangeSignatureService;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Online records (DEC-DOC-2026-12-06-01): a living record made from an Effective document and updated in OnlyOffice.
 *
 * Rules the server holds: the Effective document is never written; only a person named as maintainer opens a working version, and only that person edits and submits it; a record has at most
 * one working version; submission needs a reason, a basis and a signature; the approver named for the document decides with a signature and is never the person who edited; an approved
 * version is never changed again, the one before it is kept as superseded. Every change or removal of approved text is listed with its old and new value and needs a reason; a document may allow
 * additions only (DEC-DOC-2026-12-06-02). How a document is used can only be changed while the document is being drafted.
 */
@Service
public class OnlineRecordService {
    public static final String ENTITY_TYPE = "ONLINE_RECORD";
    static final String P_VIEW = "documents.online_record.view";
    static final String P_MANAGE = "documents.online_record.manage";
    static final String P_UPDATE = "documents.online_record.update";
    static final String P_APPROVE = "documents.online_record.approve";
    private static final Set<String> EXTENSIONS = Set.of("docx", "xlsx");
    private static final int MAX_BYTES = 30 * 1024 * 1024;
    private static final Logger log = LoggerFactory.getLogger(OnlineRecordService.class);

    public record CreateRequest(UUID documentId, String name, List<UUID> updaterUserIds, boolean appendOnly) {}
    public record SubmitRequest(String reason, String basis, String signatureToken, Map<String, String> changeReasons) {}
    public record DecisionRequest(String reason, String signatureToken) {}
    /** One box of the file: which box, in which place of the order it is signed, by whom (null: whoever updates), and what the signature means. */
    public record ChainStepRequest(int stepNo, int orderNo, UUID userId) {}
    public record ChainRequest(List<ChainStepRequest> steps) {}
    public record ReplaceSignerRequest(UUID userId, String reason, String signatureToken) {}
    public record HandOverRequest(UUID toUserId, String reason) {}
    public record ReplaceUpdaterRequest(UUID fromUserId, UUID toUserId, String reason, String signatureToken) {}
    static final int MAX_BOXES = 10;

    private final JdbcTemplate jdbc;
    private final CurrentUserService currentUser;
    private final PermissionEvaluationService permissions;
    private final AuditTrailService audit;
    private final SecurityChangeSignatureService signatures;
    private final FileStorageService files;
    private final ClamAvScanService virusScan;
    private final OnlyOfficeDocumentEditService onlyOffice;
    private final NotificationDispatcher notifications;
    private final UserAccountRepository users;
    private final TransactionTemplate tx;
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<List<OnlineRecordChanges.Change>> CHANGE_LIST = new TypeReference<>() {};
    /** The comparisons made for the viewer, by version and content. Derived files: kept in memory only, never in the locked records storage; made again when asked after a restart. */
    private final Map<UUID, byte[]> comparisons = java.util.Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<UUID, byte[]> eldest) {
            return size() > 20;
        }
    });

    public OnlineRecordService(JdbcTemplate jdbc, CurrentUserService currentUser, PermissionEvaluationService permissions, AuditTrailService audit, SecurityChangeSignatureService signatures,
                               FileStorageService files, ClamAvScanService virusScan, OnlyOfficeDocumentEditService onlyOffice, NotificationDispatcher notifications, UserAccountRepository users,
                               PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.currentUser = currentUser;
        this.permissions = permissions;
        this.audit = audit;
        this.signatures = signatures;
        this.files = files;
        this.virusScan = virusScan;
        this.onlyOffice = onlyOffice;
        this.notifications = notifications;
        this.users = users;
        this.tx = new TransactionTemplate(transactionManager);
    }

    // ---------------------------------------------------------------- making a record from a document

    /**
     * What the screen of an Effective document needs to offer "Create Record" (DEC-DOC-2026-12-06-07): whether this person may, and the records the document already has
     * (the screen warns before a second one is made).
     */
    @Transactional(readOnly = true)
    public Map<String, Object> createOptions(UUID documentId) {
        UserAccount actor = actor();
        Map<String, Object> document = document(documentId);
        boolean allowed = typeAllowsRecords(documentId);
        boolean template = effectiveRevision(documentId) != null;
        boolean mayCreate = has(actor, P_MANAGE);
        List<Map<String, Object>> records = mayCreate || has(actor, P_VIEW)
                ? jdbc.queryForList("select id, record_no as \"recordNo\", name from online_records where document_id = ? order by record_no", documentId) : List.of();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("documentNumber", document.get("document_number"));
        out.put("typeAllowsRecords", allowed);
        out.put("hasEffectiveTemplate", template);
        out.put("records", records);
        out.put("canCreate", allowed && template && mayCreate);
        return out;
    }

    /** The document type says whether the documents of the type may be used to make online records. */
    private boolean typeAllowsRecords(UUID documentId) {
        Boolean allowed = jdbc.queryForObject("select coalesce(t.allows_online_records, false) from documents d left join document_types t on t.id = d.document_type_id where d.id = ?", Boolean.class, documentId);
        return Boolean.TRUE.equals(allowed);
    }

    /** What an older record kept from before records were made one by one: the approver the document named. Records made now have none; their last signature approves. */
    private Map<String, Object> settingsRow(UUID documentId) {
        return jdbc.queryForList("select s.approver_user_id, u.full_name as approver_name from online_record_settings s left join app_users u on u.id = s.approver_user_id where s.document_id = ?", documentId)
                .stream().findFirst().orElse(Map.of());
    }

    // ---------------------------------------------------------------- records

    /** What the list is narrowed by; every value is optional. usage: IN_USE or STOPPED (the Effective revision is not the one the record was made from); anything else shows both. */
    public record ListFilter(String search, String status, String myRole, UUID documentTypeId, UUID departmentId, LocalDate approvedFrom, LocalDate approvedTo, String usage, boolean waitingForMe) {}

    private static final String LIST_FROM = " from online_records r join documents d on d.id = r.document_id"
            + " left join online_record_settings s on s.document_id = r.document_id"
            + " left join online_record_versions v1 on v1.record_id = r.id and v1.version_no = 1"
            + " left join app_users ap on ap.id = s.approver_user_id"
            + " left join document_types t on t.id = d.document_type_id"
            + " left join departments dp on dp.id = d.department_id"
            + " left join online_record_versions a on a.record_id = r.id and a.status = 'APPROVED'"
            + " left join online_record_versions w on w.record_id = r.id and w.status in ('EDITING', 'PENDING_APPROVAL')"
            // the Effective revision of the document now, and the last version somebody worked on
            + " left join lateral (select dr.revision_number from document_revisions dr where dr.document_id = r.document_id and dr.status_code = 'EFFECTIVE' order by dr.effective_date desc nulls last limit 1) ef on true"
            + " left join lateral (select coalesce(v.saved_at, v.created_at) as at, v.edited_by from online_record_versions v where v.record_id = r.id and v.status <> 'DISCARDED' order by v.version_no desc limit 1) lv on true"
            + " left join app_users lu on lu.id = lv.edited_by";
    private static final String IS_MAINTAINER = "exists (select 1 from online_record_updaters m where m.record_id = r.id and m.user_id = ?)";
    /** The record is no longer used: the Effective revision is not the one it was made from. Its history stays. */
    private static final String IS_STOPPED = "(ef.revision_number is null or v1.revision_number is distinct from ef.revision_number)";
    /** A submitted update that waits for one person (given twice): with a chain, the one whose turn it is; without, the approver of the document. Never the one who made the update. */
    private static final String IS_MY_TURN = "w.status = 'PENDING_APPROVAL' and w.edited_by <> ? and case when r.chain_status = 'ACTIVE' then exists (select 1 from online_record_chain_steps cs where cs.record_id = r.id and cs.user_id = ?"
            + " and cs.order_no = (select count(*) + 1 from online_record_version_signatures vs where vs.version_id = w.id)) else s.approver_user_id = ? end";

    /** What the number on the menu counts: an update to sign or approve, and an update of the person that was sent back. The permission is needed as well as the name. */
    private String waitingFor(UserAccount actor, List<Object> args) {
        List<String> any = new ArrayList<>();
        if (has(actor, P_APPROVE)) {
            any.add("(" + IS_MY_TURN + ")");
            args.addAll(List.of(actor.getId(), actor.getId(), actor.getId()));
        }
        if (has(actor, P_UPDATE)) {
            any.add("(w.status = 'EDITING' and w.reject_reason is not null and w.edited_by = ? and " + IS_MAINTAINER + " and not " + IS_STOPPED + ")");
            args.addAll(List.of(actor.getId(), actor.getId()));
        }
        return any.isEmpty() ? "false" : "(" + String.join(" or ", any) + ")";
    }

    @Transactional(readOnly = true)
    public long countWaitingForMe() {
        List<Object> args = new ArrayList<>();
        String waiting = waitingFor(actor(), args);
        Long total = jdbc.queryForObject("select count(*)" + LIST_FROM + " where " + waiting, Long.class, args.toArray());
        return total == null ? 0 : total;
    }

    /** A person without a record permission sees the records they are named on, and no others. */
    private void visibleTo(UserAccount actor, StringBuilder where, List<Object> args) {
        if (has(actor, P_VIEW) || has(actor, P_MANAGE)) return;
        where.append(" and (").append(IS_MAINTAINER).append(" or s.approver_user_id = ? or exists (select 1 from online_record_chain_steps cs where cs.record_id = r.id and cs.user_id = ?))");
        args.add(actor.getId());
        args.add(actor.getId());
        args.add(actor.getId());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(int page, int limit, ListFilter filter, String sortBy, String sortDirection) {
        UserAccount actor = actor();
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        visibleTo(actor, where, args);
        if (!blank(filter.search())) {
            String like = "%" + filter.search().trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (lower(r.record_no) like ? or lower(r.name) like ? or lower(d.document_number) like ? or lower(d.document_name) like ?)");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        String state = "coalesce(w.status, 'APPROVED')";
        if (filter.status() != null && Set.of("APPROVED", "EDITING", "PENDING_APPROVAL").contains(filter.status())) {
            where.append(" and ").append(state).append(" = ?");
            args.add(filter.status());
        }
        if ("UPDATE".equals(filter.myRole())) {
            where.append(" and ").append(IS_MAINTAINER);
            args.add(actor.getId());
        } else if ("APPROVE".equals(filter.myRole())) {
            where.append(" and (s.approver_user_id = ? or exists (select 1 from online_record_chain_steps cs where cs.record_id = r.id and cs.user_id = ?))");
            args.add(actor.getId());
            args.add(actor.getId());
        }
        if (filter.waitingForMe()) where.append(" and ").append(waitingFor(actor, args));
        if ("IN_USE".equals(filter.usage())) where.append(" and not ").append(IS_STOPPED);
        else if ("STOPPED".equals(filter.usage())) where.append(" and ").append(IS_STOPPED);
        if (filter.documentTypeId() != null) {
            where.append(" and d.document_type_id = ?");
            args.add(filter.documentTypeId());
        }
        if (filter.departmentId() != null) {
            where.append(" and d.department_id = ?");
            args.add(filter.departmentId());
        }
        // days are the days of the site (UTC+7), as the screen shows them
        String approvedDay = "(coalesce(a.decided_at, a.created_at) at time zone 'Asia/Ho_Chi_Minh')::date";
        if (filter.approvedFrom() != null) {
            where.append(" and ").append(approvedDay).append(" >= ?");
            args.add(java.sql.Date.valueOf(filter.approvedFrom()));
        }
        if (filter.approvedTo() != null) {
            where.append(" and ").append(approvedDay).append(" <= ?");
            args.add(java.sql.Date.valueOf(filter.approvedTo()));
        }
        Integer total = jdbc.queryForObject("select count(*)" + LIST_FROM + where, Integer.class, args.toArray());
        Map<String, String> sorts = Map.ofEntries(Map.entry("recordNo", "r.record_no"), Map.entry("name", "lower(r.name)"), Map.entry("documentNumber", "d.document_number"),
                Map.entry("versionNo", "a.version_no"), Map.entry("updatedAt", "coalesce(a.decided_at, a.created_at)"), Map.entry("status", state),
                Map.entry("documentType", "lower(t.name)"), Map.entry("department", "lower(dp.name)"), Map.entry("approver", "lower(ap.full_name)"),
                Map.entry("lastUpdatedBy", "lower(lu.full_name)"), Map.entry("lastUpdatedOn", "lv.at"), Map.entry("revisionNumber", "ef.revision_number"), Map.entry("revisionStatus", IS_STOPPED));
        String order = sorts.getOrDefault(sortBy == null ? "" : sortBy, "r.record_no") + ("desc".equalsIgnoreCase(sortDirection) ? " desc" : " asc") + " nulls last";
        int size = Math.min(Math.max(limit, 1), 100);
        int current = Math.max(page, 1);
        // the three flags are what the row menu offers; the server checks again when the action is taken
        List<Object> pageArgs = new ArrayList<>(List.of(actor.getId(), actor.getId(), actor.getId(), actor.getId(), actor.getId(), actor.getId()));
        pageArgs.addAll(args);
        pageArgs.add(size);
        pageArgs.add((current - 1) * size);
        List<Map<String, Object>> rows = jdbc.queryForList("select r.id, r.record_no as \"recordNo\", r.name, d.id as \"documentId\", d.document_number as \"documentNumber\", d.document_name as \"documentName\","
                + " t.name as \"documentType\", dp.name as \"department\", ap.full_name as \"approverName\","
                + " ef.revision_number as \"revisionNumber\", a.revision_number as \"recordRevisionNumber\", lu.full_name as \"lastUpdatedBy\", lv.at as \"lastUpdatedOn\","
                + " a.version_no as \"versionNo\", coalesce(a.decided_at, a.created_at) as \"updatedAt\", " + state + " as status,"
                + " (w.id is null and not " + IS_STOPPED + " and " + IS_MAINTAINER + ") as \"canOpen\","
                + " " + IS_STOPPED + " as stopped,"
                + " coalesce(w.status = 'EDITING' and w.edited_by = ? and " + IS_MAINTAINER + ", false) as \"canContinue\","
                + " coalesce(" + IS_MY_TURN + ", false) as \"canDecide\""
                + LIST_FROM + where + " order by " + order + ", r.id limit ? offset ?", pageArgs.toArray());
        // the menu of a row offers what the person may do: the name on the document and the permission, both
        boolean mayUpdate = has(actor, P_UPDATE), mayApprove = has(actor, P_APPROVE);
        rows.forEach(r -> {
            r.put("canOpen", Boolean.TRUE.equals(r.get("canOpen")) && mayUpdate);
            r.put("canContinue", Boolean.TRUE.equals(r.get("canContinue")) && mayUpdate);
            r.put("canDecide", Boolean.TRUE.equals(r.get("canDecide")) && mayApprove);
        });
        int count = total == null ? 0 : total;
        return Map.of("data", rows, "pagination", Map.of("page", current, "limit", size, "total", count, "totalPages", Math.max(1, (int) Math.ceil(count / (double) size))));
    }

    /** The document types and departments that occur among the records the person may see. */
    @Transactional(readOnly = true)
    public Map<String, Object> filterOptions() {
        UserAccount actor = actor();
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        visibleTo(actor, where, args);
        return Map.of(
                "documentTypes", jdbc.queryForList("select distinct t.id, t.name" + LIST_FROM + where + " and t.id is not null order by t.name", args.toArray()),
                "departments", jdbc.queryForList("select distinct dp.id, dp.name" + LIST_FROM + where + " and dp.id is not null order by dp.name", args.toArray()));
    }

    @Transactional
    public Map<String, Object> create(CreateRequest request) {
        UserAccount actor = actor();
        requirePermission(actor, P_MANAGE);
        if (request == null || request.documentId() == null) throw bad("ONLINE_RECORD_NAME_REQUIRED");
        UUID documentId = request.documentId();
        // one creation at a time for a document, so that the numbers stay in order
        jdbc.queryForList("select id from documents where id = ? for update", documentId);
        Map<String, Object> document = document(documentId);
        if (!typeAllowsRecords(documentId)) throw conflict("ONLINE_RECORD_NOT_ENABLED");
        Map<String, Object> template = effectiveRevision(documentId);
        if (template == null) throw conflict("ONLINE_RECORD_TEMPLATE_NOT_EFFECTIVE");
        List<UUID> updaters = request.updaterUserIds() == null ? List.of() : request.updaterUserIds().stream().filter(Objects::nonNull).distinct().toList();
        if (updaters.isEmpty() || updaters.size() > 30) throw bad("ONLINE_RECORD_MAINTAINER_REQUIRED");
        for (UUID id : updaters) requireUpdater(id);
        Integer existing = jdbc.queryForObject("select count(*) from online_records where document_id = ?", Integer.class, documentId);
        String name = request.name() == null || request.name().isBlank() ? (existing == null || existing == 0 ? String.valueOf(document.get("document_name")) : null) : request.name().trim();
        if (name == null || name.length() > 255) throw bad("ONLINE_RECORD_NAME_REQUIRED");
        Integer same = jdbc.queryForObject("select count(*) from online_records where document_id = ? and lower(name) = lower(?)", Integer.class, documentId, name);
        if (same != null && same > 0) throw conflict("ONLINE_RECORD_NAME_USED");
        UUID id = UUID.randomUUID();
        String recordNo = document.get("document_number") + "-R" + String.format("%02d", (existing == null ? 0 : existing) + 1);
        jdbc.update("insert into online_records(id, document_id, record_no, name, created_by, append_only) values (?,?,?,?,?,?)", id, documentId, recordNo, name, actor.getId(), request.appendOnly());
        for (UUID updater : updaters) jdbc.update("insert into online_record_updaters(record_id, user_id) values (?, ?)", id, updater);
        // version 1 is the approved template itself: nothing is written into it yet, so there is nothing to approve
        byte[] bytes = templateBytes(template);
        insertVersion(actor, id, 1, "APPROVED", template, bytes);
        List<String> names = jdbc.queryForList("select u.full_name from online_record_updaters m join app_users u on u.id = m.user_id where m.record_id = ? order by 1", String.class, id);
        audit.logAs(actor, ENTITY_TYPE, recordNo, id, "ONLINE_RECORD_CREATED", null, "APPROVED", "Record created from the Effective document " + document.get("document_number") + " revision " + template.get("revision_number"),
                List.of(new AuditTrailChangeResponse("Record Name", null, name), new AuditTrailChangeResponse("Template Revision", null, String.valueOf(template.get("revision_number"))),
                        new AuditTrailChangeResponse("Who updates the record", null, String.join(", ", names)), new AuditTrailChangeResponse("Additions only", null, request.appendOnly() ? "Yes" : "No")));
        return get(id);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UUID recordId) {
        UserAccount actor = actor();
        Map<String, Object> record = record(recordId);
        UUID documentId = (UUID) record.get("document_id");
        if (!mayRead(actor, recordId)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        Map<String, Object> settings = settingsRow(documentId);
        boolean maintainer = isUpdater(recordId, actor.getId());
        boolean approver = actor.getId().equals(settings.get("approver_user_id"));
        boolean chainActive = "ACTIVE".equals(record.get("chain_status"));
        List<Map<String, Object>> steps = chainSteps(recordId);
        boolean signer = steps.stream().anyMatch(st -> actor.getId().equals(st.get("userId")));
        boolean insider = maintainer || approver || signer || has(actor, P_MANAGE);
        // a name on the document is not enough: the permission to update and the permission to approve are checked as well
        boolean mayUpdate = maintainer && has(actor, P_UPDATE);
        boolean mayApprove = approver && has(actor, P_APPROVE);
        List<Map<String, Object>> versions = jdbc.queryForList("""
                select v.id, v.version_no as "versionNo", v.status, v.kind, (v.sha256 is distinct from v.base_sha256) as "changed", v.revision_number as "revisionNumber", v.file_name as "fileName", v.reason, v.basis,
                       v.edited_by as "editedById", e.full_name as "editedByName", v.created_at as "createdAt", v.submitted_at as "submittedAt",
                       v.change_summary as "changes", d.full_name as "decidedByName", v.decided_at as "decidedAt", v.reject_reason as "rejectReason", v.discard_reason as "discardReason"
                  from online_record_versions v join app_users e on e.id = v.edited_by left join app_users d on d.id = v.decided_by
                 where v.record_id = ? order by v.version_no desc
                """, recordId);
        versions.forEach(v -> v.put("changes", changeList(v.get("changes"))));
        Map<Object, List<Map<String, Object>>> signed = new LinkedHashMap<>();
        jdbc.queryForList("""
                select s.version_id as "versionId", s.step_no as "stepNo", s.order_no as "orderNo", u.full_name as "userName", s.signed_at as "signedAt"
                  from online_record_version_signatures s join app_users u on u.id = s.user_id join online_record_versions v on v.id = s.version_id
                 where v.record_id = ? order by s.order_no
                """, recordId).forEach(row -> signed.computeIfAbsent(row.get("versionId"), k -> new ArrayList<>()).add(row));
        versions.forEach(v -> v.put("signatures", signed.getOrDefault(v.get("id"), List.of())));
        if (!insider) versions = versions.stream().filter(v -> Set.of("APPROVED", "SUPERSEDED").contains(String.valueOf(v.get("status")))).toList();
        Map<String, Object> current = versions.stream().filter(v -> "APPROVED".equals(v.get("status"))).findFirst().orElse(null);
        Map<String, Object> working = versions.stream().filter(v -> Set.of("EDITING", "PENDING_APPROVAL").contains(String.valueOf(v.get("status")))).findFirst().orElse(null);
        Map<String, Object> template = effectiveRevision(documentId);
        // a record is used only while the Effective revision is the one it was made from; after that it stays for the history and a new one is made from the new revision
        boolean stopped = isStopped(recordId, template);
        boolean editor = working != null && actor.getId().equals(working.get("editedById"));
        boolean editing = working != null && "EDITING".equals(working.get("status"));
        boolean pending = working != null && "PENDING_APPROVAL".equals(working.get("status"));
        Map<String, Object> capabilities = new LinkedHashMap<>();
        String chainStatus = String.valueOf(record.get("chain_status"));
        boolean settingUp = working != null && "SETUP".equals(working.get("kind"));
        // with a chain, the one whose turn it is signs or sends back; without, the approver of the document
        Map<String, Object> turn = pending && chainActive ? nextStep(working.get("id")) : null;
        boolean myTurn = turn != null && actor.getId().equals(turn.get("userId")) && !editor && has(actor, P_APPROVE);
        boolean allSigned = chainActive && !steps.isEmpty() && current != null && ((List<?>) current.get("signatures")).size() == steps.size();
        boolean wordFile = current != null && String.valueOf(current.get("fileName")).toLowerCase(Locale.ROOT).endsWith(".docx");
        capabilities.put("openForUpdate", mayUpdate && working == null && !stopped && !"SETUP".equals(chainStatus) && (chainActive || settings.get("approver_user_id") != null));
        capabilities.put("edit", editing && editor && (settingUp ? has(actor, P_MANAGE) : mayUpdate));
        capabilities.put("submit", editing && editor && mayUpdate && !settingUp);
        // the working version can be given to another person who updates this record: by the one who holds it, or by the person who manages records
        capabilities.put("handOver", editing && !settingUp && ((editor && mayUpdate) || has(actor, P_MANAGE)) && jdbc.queryForObject("select count(*) from online_record_updaters where record_id = ?", Integer.class, recordId) > 1);
        capabilities.put("discard", editing && ((editor && has(actor, P_UPDATE)) || has(actor, P_MANAGE)));
        capabilities.put("approve", pending && mayApprove && !editor && !chainActive);
        capabilities.put("reject", chainActive ? pending && myTurn : pending && mayApprove && !editor);
        capabilities.put("sign", pending && chainActive && myTurn);
        capabilities.put("setUpSignatures", "NONE".equals(chainStatus) && working == null && !stopped && has(actor, P_MANAGE) && template != null && wordFile);
        capabilities.put("configureSignatures", "SETUP".equals(chainStatus) && settingUp && has(actor, P_MANAGE));
        // a record no longer used has nothing to change, except the signer of an update still waiting for signatures
        capabilities.put("replaceSigner", chainActive && has(actor, P_MANAGE) && (!stopped || pending));
        capabilities.put("replaceUpdater", has(actor, P_MANAGE) && !stopped);
        capabilities.put("exportPdf", allSigned && (maintainer || has(actor, P_MANAGE)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", recordId);
        out.put("recordNo", record.get("record_no"));
        out.put("name", record.get("name"));
        out.put("documentId", documentId);
        out.put("documentNumber", record.get("document_number"));
        out.put("documentName", record.get("document_name"));
        out.put("appendOnly", Boolean.TRUE.equals(record.get("append_only")));
        out.put("approverName", settings.get("approver_name"));
        out.put("maintainers", jdbc.queryForList("select u.full_name from online_record_updaters m join app_users u on u.id = m.user_id where m.record_id = ? order by 1", String.class, recordId));
        out.put("maintainerList", jdbc.queryForList("select u.id, u.full_name as \"fullName\" from online_record_updaters m join app_users u on u.id = m.user_id where m.record_id = ? order by 2", recordId));
        out.put("createdByName", record.get("created_by_name"));
        out.put("createdAt", record.get("created_at"));
        out.put("currentVersion", current);
        out.put("workingVersion", working);
        out.put("versions", versions);
        out.put("templateRevision", template == null ? null : template.get("revision_number"));
        out.put("stopped", stopped);
        out.put("capabilities", capabilities);
        Map<String, Object> chain = new LinkedHashMap<>();
        chain.put("status", chainStatus);
        chain.put("steps", steps);
        chain.put("nextStepNo", turn == null ? null : turn.get("stepNo"));
        out.put("chain", chain);
        return out;
    }

    // ---------------------------------------------------------------- updating

    /** The approved file as the next update starts from it: the stamps of the last signatures are boxes again, so that a version carries only its own signatures. */
    private byte[] startingFile(Map<String, Object> record, Map<String, Object> approved) {
        byte[] bytes = read(approved);
        if (!"ACTIVE".equals(record.get("chain_status"))) return bytes;
        try {
            return OnlineRecordSignatureBoxes.revert(bytes, signaturesOf(approved.get("id")));
        } catch (IOException | RuntimeException failure) {
            log.warn("The signatures of online record version {} could not be made boxes again", approved.get("id"), failure);
            throw conflict("ONLINE_RECORD_FILE_INVALID");
        }
    }

    @Transactional
    public Map<String, Object> openForUpdate(UUID recordId) {
        UserAccount actor = actor();
        Map<String, Object> record = lockedRecord(recordId);
        UUID documentId = (UUID) record.get("document_id");
        if (!isUpdater(recordId, actor.getId()) || !has(actor, P_UPDATE)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        Integer open = jdbc.queryForObject("select count(*) from online_record_versions where record_id = ? and status in ('EDITING', 'PENDING_APPROVAL')", Integer.class, recordId);
        if (open != null && open > 0) throw conflict("ONLINE_RECORD_ALREADY_BEING_UPDATED");
        Map<String, Object> template = effectiveRevision(documentId);
        if (template == null) throw conflict("ONLINE_RECORD_TEMPLATE_NOT_EFFECTIVE");
        if (isStopped(recordId, template)) throw conflict("ONLINE_RECORD_STOPPED");
        Map<String, Object> current = jdbc.queryForMap("select * from online_record_versions where record_id = ? and status = 'APPROVED'", recordId);
        if ("SETUP".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_CHAIN_SETUP_OPEN");
        // nobody approves for the document any more: without a signature chain there is nobody to decide the update
        if (!"ACTIVE".equals(record.get("chain_status")) && settingsRow(documentId).get("approver_user_id") == null) throw conflict("ONLINE_RECORD_CHAIN_REQUIRED");
        byte[] bytes = startingFile(record, current);
        Integer next = jdbc.queryForObject("select max(version_no) + 1 from online_record_versions where record_id = ?", Integer.class, recordId);
        int number = next == null ? 1 : next;
        Map<String, Object> layout = new LinkedHashMap<>();
        layout.put("id", current.get("revision_id"));
        layout.put("revision_number", current.get("revision_number"));
        layout.put("file_name", current.get("file_name"));
        insertVersion(actor, recordId, number, "EDITING", layout, bytes);
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_OPENED_FOR_UPDATE", "APPROVED", "EDITING",
                "Working version " + number + " opened from version " + current.get("version_no"));
        return get(recordId);
    }

    /** The editor of the working version: only the person who opened it, only while it is being edited. */
    @Transactional(readOnly = true)
    public ObjectNode editConfig(UUID versionId) {
        UserAccount actor = actor();
        Map<String, Object> v = version(versionId);
        requireEditor(actor, v);
        return onlyOffice.buildOnlineRecordEditConfig(versionId, String.valueOf(v.get("edit_key")), String.valueOf(v.get("file_name")), actor);
    }

    /** What the document server fetches when it opens a version. The caller has verified the file token. */
    @Transactional(readOnly = true)
    public byte[] bytesForOnlyOffice(UUID versionId) {
        return read(version(versionId));
    }

    /** What the document server fetches for a comparison: the one made when the viewer was asked for, addressed by the pair it compares. */
    public byte[] comparisonBytes(UUID comparisonId) {
        byte[] made = comparisons.get(comparisonId);
        if (made == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_FILE_UNAVAILABLE");
        return made;
    }

    private static UUID comparisonId(Map<String, Object> base, Map<String, Object> version) {
        return UUID.nameUUIDFromBytes((base.get("id") + ":" + base.get("sha256") + ">" + version.get("id") + ":" + version.get("sha256")).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /**
     * The tracked-changes comparison of a version with the approved version before it (Word only). Made before the viewer opens: the document server makes the comparison, so it must not be
     * asked while it is itself waiting for this file (they would wait for each other).
     */
    private byte[] compare(Map<String, Object> base, Map<String, Object> v) {
        Path before = null;
        Path after = null;
        try {
            before = Files.createTempFile("record-base-", ".docx");
            after = Files.createTempFile("record-new-", ".docx");
            Files.write(before, read(base));
            Files.write(after, read(v));
            return onlyOffice.compareDocuments(before, after);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to prepare the comparison", ex);
        } finally {
            delete(before);
            delete(after);
        }
    }

    /** A save reported by the document server. Written only into a version that is still being edited; the previous files are kept. */
    public void applySave(UUID versionId, byte[] edited, boolean closing) {
        tx.executeWithoutResult(status -> {
            Map<String, Object> v = lockedVersion(versionId);
            if (!"EDITING".equals(v.get("status"))) {
                log.warn("A save of online record version {} in status {} was not applied", versionId, v.get("status"));
                return;
            }
            if (edited == null || edited.length < 4 || edited.length > MAX_BYTES || edited[0] != 'P' || edited[1] != 'K') throw new IllegalStateException("ONLINE_RECORD_FILE_INVALID");
            if (virusScan.isEnabled() && !virusScan.scan(edited).clean()) throw new IllegalStateException("ONLINE_RECORD_FILE_REJECTED");
            FileStorageService.StorageWriteResult stored = store((UUID) v.get("record_id"), (Integer) v.get("version_no"), String.valueOf(v.get("file_name")), edited);
            // after the last person leaves, the document server forgets the key: the next opening needs a new one
            jdbc.update("update online_record_versions set storage_provider = ?, stored_path = ?, sha256 = ?, saved_at = now(), edit_key = ? where id = ?",
                    stored.provider(), stored.storedPath(), sha256(edited), closing ? newKey() : v.get("edit_key"), versionId);
        });
    }

    /** Asks the open editor to save now and waits for the file to arrive, so that what is signed is what was typed. */
    private void flushEditor(UUID versionId) {
        Map<String, Object> v = version(versionId);
        Object before = v.get("saved_at");
        int code = onlyOffice.forceSaveByKey(String.valueOf(v.get("edit_key")));
        // 1: no editing session is open; 4: nothing changed since the last save -- nothing to wait for
        if (code == 1 || code == 4) return;
        if (code != 0) throw conflict("ONLINE_RECORD_SAVE_FAILED");
        long deadline = System.currentTimeMillis() + 25_000;
        while (System.currentTimeMillis() < deadline) {
            if (!Objects.equals(before, version(versionId).get("saved_at"))) return;
            try {
                Thread.sleep(500);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        throw conflict("ONLINE_RECORD_SAVE_FAILED");
    }

    /** What the working version adds, changes and removes, as the editor will be asked to account for it. The open editor is asked to save first. */
    public Map<String, Object> changes(UUID versionId) {
        requireEditor(actor(), version(versionId));
        flushEditor(versionId);
        Map<String, Object> v = version(versionId);
        return Map.of("changes", changesOf(v), "additionsOnly", additionsOnly(v), "unchanged", Objects.equals(v.get("sha256"), v.get("base_sha256")));
    }

    private List<OnlineRecordChanges.Change> changesOf(Map<String, Object> v) {
        Map<String, Object> base = previousApproved(v);
        return base == null ? List.of() : between(base, v);
    }

    private List<OnlineRecordChanges.Change> between(Map<String, Object> base, Map<String, Object> v) {
        try {
            return OnlineRecordChanges.between(read(base), read(v), extension(String.valueOf(v.get("file_name"))), signaturesOf(base.get("id"), v.get("id")));
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ResponseStatusException refusal) throw refusal;
            log.warn("The changes of online record version {} could not be read", v.get("id"), failure);
            // without the list nothing proves that approved content was kept, so nothing is submitted
            throw conflict("ONLINE_RECORD_CHANGES_UNREADABLE");
        }
    }

    /** Whether this version may only add. A version started from a newer template necessarily differs from the old layout: it gives reasons instead. */
    private boolean additionsOnly(Map<String, Object> v) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("select append_only from online_records where id = ?", Boolean.class, v.get("record_id")))) return false;
        Map<String, Object> base = previousApproved(v);
        return base != null && Objects.equals(String.valueOf(base.get("revision_number")), String.valueOf(v.get("revision_number")));
    }

    /** The list that is kept: every change of something that already held text carries the reason of the editor. */
    private List<OnlineRecordChanges.Change> accountFor(Map<String, Object> v, Map<String, String> reasons) {
        List<OnlineRecordChanges.Change> changes = changesOf(v);
        boolean additionsOnly = additionsOnly(v);
        List<OnlineRecordChanges.Change> out = new ArrayList<>();
        for (OnlineRecordChanges.Change change : changes) {
            if (!change.touchesExisting()) {
                out.add(change);
                continue;
            }
            if (additionsOnly) throw conflict("ONLINE_RECORD_ONLY_ADDITIONS");
            String reason = reasons == null ? null : reasons.get(change.key());
            if (blank(reason)) throw conflict("ONLINE_RECORD_CHANGE_REASON_REQUIRED");
            if (reason.length() > 1000) throw bad("ONLINE_RECORD_TEXT_TOO_LONG");
            out.add(change.withReason(reason.trim()));
        }
        return out;
    }

    private static List<OnlineRecordChanges.Change> changeList(Object json) {
        if (json == null) return null;
        try {
            return JSON.readValue(String.valueOf(json), CHANGE_LIST);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** The old and new values, one line of the Audit Trail for each change. */
    private static List<AuditTrailChangeResponse> auditLines(List<OnlineRecordChanges.Change> changes) {
        return changes.stream().map(c -> {
            String place = switch (c.place()) {
                case "TABLE" -> "Table " + c.table() + ", row " + c.row();
                case "PARAGRAPH" -> "Paragraph " + c.row();
                case "HEADER_FOOTER" -> "Header or footer " + c.row();
                default -> "Sheet " + c.place().substring("SHEET:".length()) + ", row " + c.row();
            };
            String kind = switch (c.kind()) {
                case OnlineRecordChanges.ADDED -> "added";
                case OnlineRecordChanges.REMOVED -> "removed";
                default -> "changed";
            };
            return new AuditTrailChangeResponse(place + " (" + kind + (c.reason() == null ? "" : ": " + c.reason()) + ")", values(c, true), values(c, false));
        }).toList();
    }

    private static String values(OnlineRecordChanges.Change change, boolean before) {
        String joined = change.fields().stream().map(f -> {
            String value = before ? f.before() : f.after();
            return value.isEmpty() ? null : (f.column().isEmpty() ? value : f.column() + ": " + value);
        }).filter(Objects::nonNull).collect(java.util.stream.Collectors.joining("; "));
        return joined.isEmpty() ? null : joined;
    }

    /** Not one transaction on purpose: the save of the editor arrives in a request of its own and must be visible here. */
    public Map<String, Object> submit(UUID versionId, SubmitRequest request) {
        UserAccount actor = actor();
        requireEditor(actor, version(versionId));
        if (request == null || blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        if (blank(request.basis())) throw bad("ONLINE_RECORD_BASIS_REQUIRED");
        if (request.reason().length() > 1000 || request.basis().length() > 1000) throw bad("ONLINE_RECORD_TEXT_TOO_LONG");
        signatures.requireValidToken(actor, request.signatureToken());
        flushEditor(versionId);
        String[] editKey = new String[1];
        UUID recordId = tx.execute(status -> {
            Map<String, Object> v = lockedVersion(versionId);
            requireEditor(actor, v);
            if ("SETUP".equals(v.get("kind"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
            if (Objects.equals(v.get("sha256"), v.get("base_sha256"))) throw conflict("ONLINE_RECORD_NOTHING_CHANGED");
            editKey[0] = String.valueOf(v.get("edit_key"));
            Map<String, Object> record = record((UUID) v.get("record_id"));
            UUID id = (UUID) record.get("id");
            boolean chain = "ACTIVE".equals(record.get("chain_status"));
            // before the reasons are asked for: a missing signature box is the first thing to put right
            if (chain) requireAllBoxes(v, id);
            List<OnlineRecordChanges.Change> changes = accountFor(v, request.changeReasons());
            ElectronicSignature signature = signatures.record(actor, request.signatureToken(), "ONLINE_RECORD_SUBMITTED", ENTITY_TYPE, id,
                    record.get("record_no") + " v" + v.get("version_no"), request.reason().trim(), "EDITING", "PENDING_APPROVAL");
            // with a chain, the person who updates signs the first box now, in the file itself
            String checksum = String.valueOf(v.get("sha256"));
            Map<String, Object> following = null;
            if (chain) {
                checksum = stampStep(v, updaterStep(id), actor, signature, "ONLINE_RECORD_SUBMITTED");
                following = nextStep(versionId);
            }
            try {
                jdbc.update("update online_record_versions set change_summary = ? where id = ?", JSON.writeValueAsString(changes), versionId);
            } catch (JsonProcessingException ex) {
                throw new IllegalStateException(ex);
            }
            List<AuditTrailChangeResponse> lines = new ArrayList<>();
            lines.add(new AuditTrailChangeResponse("Basis", null, request.basis().trim()));
            lines.add(new AuditTrailChangeResponse("File Checksum (SHA-256)", null, checksum));
            if (chain) lines.add(new AuditTrailChangeResponse("Signature", null, "Box 1 signed by " + actor.getFullName()));
            lines.addAll(auditLines(changes));
            jdbc.update("update online_record_versions set status = 'PENDING_APPROVAL', reason = ?, basis = ?, submitted_at = now(), submitted_signature_id = ?, reject_reason = null where id = ?",
                    request.reason().trim(), request.basis().trim(), signature == null ? null : signature.getId(), versionId);
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), id, "ONLINE_RECORD_SUBMITTED", "EDITING", "PENDING_APPROVAL",
                    "Version " + v.get("version_no") + " submitted. Reason: " + request.reason().trim(),
                    lines,
                    signature == null ? null : signature.getId());
            // the one who must act: the next signer of the chain, else the approver of the document
            UUID waitingFor = following != null ? (UUID) following.get("userId") : (UUID) settingsRow((UUID) record.get("document_id")).get("approver_user_id");
            String what = record.get("record_no") + " " + record.get("name");
            tell("online_record.pending_approval", waitingFor, actor, record, "Record to sign",
                    what + ", version " + v.get("version_no") + ": " + request.reason().trim(),
                    chain ? "Hồ sơ chờ bạn ký" : "Hồ sơ chờ bạn duyệt",
                    what + ", phiên bản nội dung " + v.get("version_no") + ": " + request.reason().trim());
            return id;
        });
        onlyOffice.dropSession(editKey[0]);
        return tx.execute(status -> get(recordId));
    }

    @Transactional
    public Map<String, Object> approve(UUID versionId, DecisionRequest request) {
        UserAccount actor = actor();
        Map<String, Object> v = lockedVersion(versionId);
        Map<String, Object> record = lockedRecord((UUID) v.get("record_id"));
        // with a chain every signature is a step of it: the last one approves
        if ("ACTIVE".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_USE_SIGN");
        requireDecider(actor, v, record);
        String token = request == null ? null : request.signatureToken();
        signatures.requireValidToken(actor, token);
        read(v); // the file that is approved must be the file that was submitted (checksum)
        UUID recordId = (UUID) record.get("id");
        ElectronicSignature signature = signatures.record(actor, token, "ONLINE_RECORD_APPROVED", ENTITY_TYPE, recordId, record.get("record_no") + " v" + v.get("version_no"),
                request == null || blank(request.reason()) ? "Approved" : request.reason().trim(), "PENDING_APPROVAL", "APPROVED");
        jdbc.update("update online_record_versions set status = 'SUPERSEDED' where record_id = ? and status = 'APPROVED'", recordId);
        jdbc.update("update online_record_versions set status = 'APPROVED', decided_by = ?, decided_at = now(), decision_signature_id = ? where id = ?", actor.getId(), signature == null ? null : signature.getId(), versionId);
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_APPROVED", "PENDING_APPROVAL", "APPROVED", "Version " + v.get("version_no") + " approved",
                List.of(new AuditTrailChangeResponse("File Checksum (SHA-256)", null, String.valueOf(v.get("sha256")))), signature == null ? null : signature.getId());
        tell("online_record.approved", (UUID) v.get("edited_by"), actor, record, "Update approved",
                record.get("record_no") + " " + record.get("name") + ", version " + v.get("version_no") + " was approved by " + actor.getFullName() + ".",
                "Bản cập nhật đã được duyệt",
                record.get("record_no") + " " + record.get("name") + ", phiên bản nội dung " + v.get("version_no") + " đã được " + actor.getFullName() + " duyệt.");
        return get(recordId);
    }

    @Transactional
    public Map<String, Object> reject(UUID versionId, DecisionRequest request) {
        UserAccount actor = actor();
        Map<String, Object> v = lockedVersion(versionId);
        Map<String, Object> record = lockedRecord((UUID) v.get("record_id"));
        boolean chain = "ACTIVE".equals(record.get("chain_status"));
        if (chain) requireSigner(actor, v); else requireDecider(actor, v, record);
        if (request == null || blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        signatures.requireValidToken(actor, request.signatureToken());
        UUID recordId = (UUID) record.get("id");
        ElectronicSignature signature = signatures.record(actor, request.signatureToken(), "ONLINE_RECORD_REJECTED", ENTITY_TYPE, recordId, record.get("record_no") + " v" + v.get("version_no"),
                request.reason().trim(), "PENDING_APPROVAL", "EDITING");
        if (chain) takeSignaturesBack(v);
        jdbc.update("update online_record_versions set status = 'EDITING', reject_reason = ?, edit_key = ? where id = ?", request.reason().trim(), newKey(), versionId);
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_REJECTED", "PENDING_APPROVAL", "EDITING",
                "Version " + v.get("version_no") + " sent back. Reason: " + request.reason().trim(), List.of(), signature == null ? null : signature.getId());
        tell("online_record.rejected", (UUID) v.get("edited_by"), actor, record, "Update sent back",
                record.get("record_no") + " " + record.get("name") + ", version " + v.get("version_no") + " was sent back by " + actor.getFullName() + ": " + request.reason().trim(),
                "Bản cập nhật bị trả lại",
                record.get("record_no") + " " + record.get("name") + ", phiên bản nội dung " + v.get("version_no") + " bị " + actor.getFullName() + " trả lại: " + request.reason().trim());
        return get(recordId);
    }

    @Transactional
    public Map<String, Object> discard(UUID versionId, DecisionRequest request) {
        UserAccount actor = actor();
        Map<String, Object> v = lockedVersion(versionId);
        Map<String, Object> record = lockedRecord((UUID) v.get("record_id"));
        if (!((actor.getId().equals(v.get("edited_by")) && has(actor, P_UPDATE)) || has(actor, P_MANAGE))) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        if (!"EDITING".equals(v.get("status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        if (request == null || blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        jdbc.update("update online_record_versions set status = 'DISCARDED', discard_reason = ? where id = ?", request.reason().trim(), versionId);
        // the work on the boxes is given up: the record is as it was before it
        if ("SETUP".equals(v.get("kind"))) {
            jdbc.update("delete from online_record_chain_steps where record_id = ?", record.get("id"));
            jdbc.update("update online_records set chain_status = 'NONE' where id = ?", record.get("id"));
        }
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), (UUID) record.get("id"), "ONLINE_RECORD_DISCARDED", "EDITING", "DISCARDED",
                "Working version " + v.get("version_no") + " discarded. Reason: " + request.reason().trim());
        onlyOffice.dropSession(String.valueOf(v.get("edit_key")));
        return get((UUID) record.get("id"));
    }

    // ---------------------------------------------------------------- the signature chain (DEC-DOC-2026-12-06-06)

    /** The boxes of the file and what is wrong with them, if anything: the setup person may add boxes and nothing else. */
    public record BoxCheck(List<Integer> boxes, String problem) {}

    /** A file is in order when its boxes are numbered 1..n once each (n from 2 to {@link #MAX_BOXES}) and nothing else differs from the approved file. */
    private BoxCheck checkSetupFile(Map<String, Object> v) {
        try {
            byte[] bytes = read(v);
            List<Integer> found = OnlineRecordSignatureBoxes.boxes(bytes);
            List<Integer> sorted = found.stream().sorted().toList();
            Map<String, Object> base = previousApproved(v);
            String problem = null;
            if (found.size() < 2) problem = "TOO_FEW";
            else if (found.size() > MAX_BOXES) problem = "TOO_MANY";
            else if (found.stream().distinct().count() != found.size()) problem = "DUPLICATE";
            else if (!sorted.equals(java.util.stream.IntStream.rangeClosed(1, found.size()).boxed().toList())) problem = "NOT_CONSECUTIVE";
            else if (base != null && !OnlineRecordSignatureBoxes.textWithoutBoxes(read(base), Map.of()).equals(OnlineRecordSignatureBoxes.textWithoutBoxes(bytes, Map.of()))) problem = "TEXT_CHANGED";
            return new BoxCheck(sorted, problem);
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ResponseStatusException refusal) throw refusal;
            log.warn("The boxes of online record version {} could not be read", v.get("id"), failure);
            throw conflict("ONLINE_RECORD_FILE_INVALID");
        }
    }

    private List<Map<String, Object>> chainSteps(UUID recordId) {
        return jdbc.queryForList("""
                select cs.step_no as "stepNo", cs.order_no as "orderNo", cs.updater, cs.user_id as "userId", u.full_name as "userName"
                  from online_record_chain_steps cs left join app_users u on u.id = cs.user_id where cs.record_id = ? order by cs.order_no
                """, recordId);
    }

    /** The step whose turn it is on a version: the first, in order, that has no signature yet. Null when all have signed. */
    private Map<String, Object> nextStep(Object versionId) {
        return jdbc.queryForList("""
                select cs.step_no as "stepNo", cs.order_no as "orderNo", cs.updater, cs.user_id as "userId"
                  from online_record_chain_steps cs join online_record_versions v on v.record_id = cs.record_id
                 where v.id = ? and not exists (select 1 from online_record_version_signatures s where s.version_id = v.id and s.step_no = cs.step_no)
                 order by cs.order_no limit 1
                """, versionId).stream().findFirst().orElse(null);
    }

    private Map<String, Object> updaterStep(UUID recordId) {
        return chainSteps(recordId).stream().filter(s -> Boolean.TRUE.equals(s.get("updater"))).findFirst().orElseThrow(() -> conflict("ONLINE_RECORD_CHAIN_NOT_CONFIGURED"));
    }

    /** Every box of the chain must still be in the file of an update: a person who updates cannot take a signature box away. */
    private void requireAllBoxes(Map<String, Object> v, UUID recordId) {
        try {
            List<Integer> found = OnlineRecordSignatureBoxes.boxes(read(v)).stream().sorted().toList();
            List<Integer> expected = chainSteps(recordId).stream().map(s -> (Integer) s.get("stepNo")).sorted().toList();
            if (!found.equals(expected)) throw conflict("ONLINE_RECORD_SIGNATURE_BOX_MISSING");
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ResponseStatusException refusal) throw refusal;
            throw conflict("ONLINE_RECORD_FILE_INVALID");
        }
    }

    /**
     * The box of the step becomes the signature of the signer, in the file of the version, written the way the E-Sign Configuration writes every signature of the system (name, what was
     * done, date and time). The new file replaces the old one (the old object is kept). Returns the checksum of the new file.
     */
    private String stampStep(Map<String, Object> v, Map<String, Object> step, UserAccount signer, ElectronicSignature signature, String meaning) {
        Instant at = signature != null && signature.getSignedAt() != null ? signature.getSignedAt() : Instant.now();
        String block = signatures.renderBlock(signature, signer, meaning, at).strip();
        byte[] signed;
        try {
            signed = OnlineRecordSignatureBoxes.sign(read(v), (Integer) step.get("stepNo"), block);
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ResponseStatusException refusal) throw refusal;
            log.warn("Box {} of online record version {} could not be signed", step.get("stepNo"), v.get("id"), failure);
            throw conflict("ONLINE_RECORD_SIGNATURE_BOX_MISSING");
        }
        replaceFile(v, signed);
        jdbc.update("insert into online_record_version_signatures(id, version_id, step_no, order_no, user_id, signed_at, signature_id, block) values (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), v.get("id"), step.get("stepNo"), step.get("orderNo"), signer.getId(), java.sql.Timestamp.from(at), signature == null ? null : signature.getId(), block);
        return sha256(signed);
    }

    /** The text written into the file for each signature of the versions (box number to text): how a signature is found again. */
    private Map<Integer, String> signaturesOf(Object... versionIds) {
        Map<Integer, String> out = new LinkedHashMap<>();
        for (Object id : versionIds) {
            jdbc.queryForList("select step_no, block from online_record_version_signatures where version_id = ? and block is not null", id)
                    .forEach(row -> out.put((Integer) row.get("step_no"), String.valueOf(row.get("block"))));
        }
        return out;
    }

    private void replaceFile(Map<String, Object> v, byte[] bytes) {
        FileStorageService.StorageWriteResult stored = store((UUID) v.get("record_id"), (Integer) v.get("version_no"), String.valueOf(v.get("file_name")), bytes);
        jdbc.update("update online_record_versions set storage_provider = ?, stored_path = ?, sha256 = ? where id = ?", stored.provider(), stored.storedPath(), sha256(bytes), v.get("id"));
    }

    /** Sent back: the stamps are boxes again and the signatures of this round are gone from the version (they stay in the Audit Trail and the e-signature records). */
    private void takeSignaturesBack(Map<String, Object> v) {
        try {
            replaceFile(v, OnlineRecordSignatureBoxes.revert(read(v), signaturesOf(v.get("id"))));
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ResponseStatusException refusal) throw refusal;
            throw conflict("ONLINE_RECORD_FILE_INVALID");
        }
        jdbc.update("delete from online_record_version_signatures where version_id = ?", v.get("id"));
    }

    /** Whose turn it is is the only one who signs or sends back; never the person who updated. */
    private void requireSigner(UserAccount actor, Map<String, Object> v) {
        if (!"PENDING_APPROVAL".equals(v.get("status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        if (actor.getId().equals(v.get("edited_by"))) throw new AccessDeniedException("ONLINE_RECORD_APPROVER_IS_EDITOR");
        Map<String, Object> turn = nextStep(v.get("id"));
        if (turn == null) throw conflict("ONLINE_RECORD_INVALID_STATE");
        if (!actor.getId().equals(turn.get("userId")) || !has(actor, P_APPROVE)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
    }

    /** The manager puts the boxes into a copy of the approved file; this opens that copy in the editor. */
    @Transactional
    public Map<String, Object> startChainSetup(UUID recordId) {
        UserAccount actor = actor();
        Map<String, Object> record = lockedRecord(recordId);
        requirePermission(actor, P_MANAGE);
        if (!"NONE".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        Integer open = jdbc.queryForObject("select count(*) from online_record_versions where record_id = ? and status in ('EDITING', 'PENDING_APPROVAL')", Integer.class, recordId);
        if (open != null && open > 0) throw conflict("ONLINE_RECORD_ALREADY_BEING_UPDATED");
        Map<String, Object> current = jdbc.queryForMap("select * from online_record_versions where record_id = ? and status = 'APPROVED'", recordId);
        if (!"docx".equals(extension(String.valueOf(current.get("file_name"))))) throw conflict("ONLINE_RECORD_CHAIN_WORD_ONLY");
        Integer next = jdbc.queryForObject("select max(version_no) + 1 from online_record_versions where record_id = ?", Integer.class, recordId);
        Map<String, Object> layout = new LinkedHashMap<>();
        layout.put("id", current.get("revision_id"));
        layout.put("revision_number", current.get("revision_number"));
        layout.put("file_name", current.get("file_name"));
        insertVersion(actor, recordId, next == null ? 1 : next, "EDITING", "SETUP", layout, read(current));
        jdbc.update("update online_records set chain_status = 'SETUP' where id = ?", recordId);
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_CHAIN_SETUP_STARTED", "NONE", "SETUP", "Signature boxes are being put into the file");
        return get(recordId);
    }

    /** What the file holds now (the open editor is asked to save first), for the screen that names who signs each box. */
    public Map<String, Object> boxes(UUID versionId) {
        UserAccount actor = actor();
        Map<String, Object> v = version(versionId);
        requireEditor(actor, v);
        if (!"SETUP".equals(v.get("kind"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        flushEditor(versionId);
        BoxCheck check = checkSetupFile(version(versionId));
        return Map.of("boxes", check.boxes(), "problem", check.problem() == null ? "" : check.problem(), "steps", chainSteps((UUID) v.get("record_id")));
    }

    /** Who signs each box and in which order. Saved only when the file is in order and every box is named. */
    public Map<String, Object> saveChain(UUID recordId, ChainRequest request) {
        UserAccount actor = actor();
        requirePermission(actor, P_MANAGE);
        Map<String, Object> setup = jdbc.queryForList("select id from online_record_versions where record_id = ? and kind = 'SETUP' and status = 'EDITING'", recordId).stream().findFirst()
                .orElseThrow(() -> conflict("ONLINE_RECORD_INVALID_STATE"));
        flushEditor((UUID) setup.get("id"));
        return tx.execute(status -> {
            Map<String, Object> record = lockedRecord(recordId);
            if (!"SETUP".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
            Map<String, Object> v = lockedVersion((UUID) setup.get("id"));
            BoxCheck check = checkSetupFile(v);
            if (check.problem() != null) throw conflict("ONLINE_RECORD_BOXES_" + check.problem());
            List<ChainStepRequest> steps = request == null || request.steps() == null ? List.of() : request.steps();
            int n = check.boxes().size();
            if (steps.size() != n || !steps.stream().map(ChainStepRequest::stepNo).sorted().toList().equals(check.boxes())
                    || !steps.stream().map(ChainStepRequest::orderNo).sorted().toList().equals(java.util.stream.IntStream.rangeClosed(1, n).boxed().toList())) throw bad("ONLINE_RECORD_CHAIN_INVALID");
            List<ChainStepRequest> updaters = steps.stream().filter(s -> s.userId() == null).toList();
            // the person who updates signs first, and there is one such box
            if (updaters.size() != 1 || updaters.getFirst().orderNo() != 1) throw bad("ONLINE_RECORD_CHAIN_UPDATER_FIRST");
            List<UUID> named = steps.stream().map(ChainStepRequest::userId).filter(Objects::nonNull).toList();
            if (named.stream().distinct().count() != named.size()) throw bad("ONLINE_RECORD_SIGNER_DUPLICATE");
            for (ChainStepRequest s : steps) {
                if (s.userId() != null) requireSigner(s.userId());
            }
            List<AuditTrailChangeResponse> lines = new ArrayList<>();
            jdbc.update("delete from online_record_chain_steps where record_id = ?", recordId);
            for (ChainStepRequest s : steps.stream().sorted(java.util.Comparator.comparingInt(ChainStepRequest::orderNo)).toList()) {
                jdbc.update("insert into online_record_chain_steps(id, record_id, step_no, order_no, updater, user_id) values (?,?,?,?,?,?)",
                        UUID.randomUUID(), recordId, s.stepNo(), s.orderNo(), s.userId() == null, s.userId());
                String who = s.userId() == null ? "Whoever updates the record" : jdbc.queryForObject("select full_name from app_users where id = ?", String.class, s.userId());
                lines.add(new AuditTrailChangeResponse("Signature " + s.orderNo() + " (box " + s.stepNo() + ")", null, who));
            }
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_CHAIN_CONFIGURED", "SETUP", "SETUP", "Who signs each box was chosen", lines);
            return get(recordId);
        });
    }

    /** A person who signs must be able to: an active account that holds the permission to approve. */
    private void requireSigner(UUID userId) {
        requireActive(userId);
        UserAccount user = users.findById(userId).orElseThrow(() -> bad("ONLINE_RECORD_PERSON_INACTIVE"));
        if (!has(user, P_APPROVE)) throw bad("ONLINE_RECORD_SIGNER_NOT_PERMITTED");
    }

    /** The chain starts: the file with the boxes becomes the approved file and the people who update are told. With a signature. */
    public Map<String, Object> activateChain(UUID recordId, DecisionRequest request) {
        UserAccount actor = actor();
        requirePermission(actor, P_MANAGE);
        signatures.requireValidToken(actor, request == null ? null : request.signatureToken());
        Map<String, Object> setup = jdbc.queryForList("select id, edit_key from online_record_versions where record_id = ? and kind = 'SETUP' and status = 'EDITING'", recordId).stream().findFirst()
                .orElseThrow(() -> conflict("ONLINE_RECORD_INVALID_STATE"));
        flushEditor((UUID) setup.get("id"));
        Map<String, Object> done = tx.execute(status -> {
            Map<String, Object> record = lockedRecord(recordId);
            if (!"SETUP".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
            Map<String, Object> v = lockedVersion((UUID) setup.get("id"));
            BoxCheck check = checkSetupFile(v);
            if (check.problem() != null) throw conflict("ONLINE_RECORD_BOXES_" + check.problem());
            List<Map<String, Object>> steps = chainSteps(recordId);
            if (!steps.stream().map(s -> (Integer) s.get("stepNo")).sorted().toList().equals(check.boxes())) throw conflict("ONLINE_RECORD_CHAIN_NOT_CONFIGURED");
            ElectronicSignature signature = signatures.record(actor, request.signatureToken(), "ONLINE_RECORD_CHAIN_ACTIVATED", ENTITY_TYPE, recordId, record.get("record_no") + " v" + v.get("version_no"),
                    blank(request.reason()) ? "Signature chain activated" : request.reason().trim(), "SETUP", "ACTIVE");
            jdbc.update("update online_record_versions set status = 'SUPERSEDED' where record_id = ? and status = 'APPROVED'", recordId);
            jdbc.update("update online_record_versions set status = 'APPROVED', reason = 'Signature boxes put into the file', change_summary = '[]', decided_by = ?, decided_at = now(), decision_signature_id = ? where id = ?",
                    actor.getId(), signature == null ? null : signature.getId(), v.get("id"));
            jdbc.update("update online_records set chain_status = 'ACTIVE' where id = ?", recordId);
            List<AuditTrailChangeResponse> lines = new ArrayList<>();
            lines.add(new AuditTrailChangeResponse("File Checksum (SHA-256)", null, String.valueOf(v.get("sha256"))));
            steps.forEach(s -> lines.add(new AuditTrailChangeResponse("Signature " + s.get("orderNo") + " (box " + s.get("stepNo") + ")", null, s.get("userName") == null ? "Whoever updates the record" : String.valueOf(s.get("userName")))));
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_CHAIN_ACTIVATED", "SETUP", "ACTIVE", "The signature chain was activated; the record can be updated", lines, signature == null ? null : signature.getId());
            jdbc.queryForList("select user_id from online_record_updaters where record_id = ?", recordId)
                    .forEach(m -> tell("online_record.approved", (UUID) m.get("user_id"), actor, record, "Ready for updating", record.get("record_no") + " " + record.get("name") + " can be updated now; each update is signed in the file.",
                            "Hồ sơ đã sẵn sàng để cập nhật", record.get("record_no") + " " + record.get("name") + " đã cập nhật được; mỗi lần cập nhật được ký trong tệp."));
            return get(recordId);
        });
        onlyOffice.dropSession(String.valueOf(setup.get("edit_key")));
        return done;
    }

    /** One signature of the chain, written into the file. The last one approves the update. */
    @Transactional
    public Map<String, Object> sign(UUID versionId, DecisionRequest request) {
        UserAccount actor = actor();
        Map<String, Object> v = lockedVersion(versionId);
        Map<String, Object> record = lockedRecord((UUID) v.get("record_id"));
        if (!"ACTIVE".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        requireSigner(actor, v);
        String token = request == null ? null : request.signatureToken();
        signatures.requireValidToken(actor, token);
        UUID recordId = (UUID) record.get("id");
        Map<String, Object> step = nextStep(versionId);
        ElectronicSignature signature = signatures.record(actor, token, "ONLINE_RECORD_SIGNED", ENTITY_TYPE, recordId, record.get("record_no") + " v" + v.get("version_no"),
                request == null || blank(request.reason()) ? "Signed" : request.reason().trim(), "PENDING_APPROVAL", "PENDING_APPROVAL");
        String checksum = stampStep(v, step, actor, signature, "ONLINE_RECORD_SIGNED");
        Map<String, Object> following = nextStep(versionId);
        List<AuditTrailChangeResponse> lines = List.of(new AuditTrailChangeResponse("File Checksum (SHA-256)", null, checksum),
                new AuditTrailChangeResponse("Signature " + step.get("orderNo") + " (box " + step.get("stepNo") + ")", null, actor.getFullName()));
        if (following != null) {
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_SIGNED", "PENDING_APPROVAL", "PENDING_APPROVAL",
                    "Version " + v.get("version_no") + " signed in box " + step.get("stepNo"), lines, signature == null ? null : signature.getId());
            tell("online_record.pending_approval", (UUID) following.get("userId"), actor, record, "Record to sign",
                    record.get("record_no") + " " + record.get("name") + ", version " + v.get("version_no") + " is signed up to box " + step.get("stepNo") + " by " + actor.getFullName() + ".",
                    "Hồ sơ chờ bạn ký",
                    record.get("record_no") + " " + record.get("name") + ", phiên bản nội dung " + v.get("version_no") + ": " + actor.getFullName() + " đã ký ô " + step.get("stepNo") + ", đến lượt bạn.");
        } else {
            jdbc.update("update online_record_versions set status = 'SUPERSEDED' where record_id = ? and status = 'APPROVED'", recordId);
            jdbc.update("update online_record_versions set status = 'APPROVED', decided_by = ?, decided_at = now(), decision_signature_id = ? where id = ?", actor.getId(), signature == null ? null : signature.getId(), versionId);
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_APPROVED", "PENDING_APPROVAL", "APPROVED",
                    "Version " + v.get("version_no") + " signed by all and approved", lines, signature == null ? null : signature.getId());
            tell("online_record.approved", (UUID) v.get("edited_by"), actor, record, "Update approved",
                    record.get("record_no") + " " + record.get("name") + ", version " + v.get("version_no") + " was signed by everybody and approved.",
                    "Bản cập nhật đã được duyệt",
                    record.get("record_no") + " " + record.get("name") + ", phiên bản nội dung " + v.get("version_no") + " đã được ký đủ và duyệt.");
        }
        return get(recordId);
    }

    /** A person who left, or who is replaced, no longer signs a box; the signatures already made keep their name. With a reason and a signature. */
    @Transactional
    public Map<String, Object> replaceSigner(UUID recordId, int stepNo, ReplaceSignerRequest request) {
        UserAccount actor = actor();
        Map<String, Object> record = lockedRecord(recordId);
        requirePermission(actor, P_MANAGE);
        if (!"ACTIVE".equals(record.get("chain_status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        Integer queued = jdbc.queryForObject("select count(*) from online_record_versions where record_id = ? and status = 'PENDING_APPROVAL'", Integer.class, recordId);
        if ((queued == null || queued == 0) && isStopped(recordId, effectiveRevision((UUID) record.get("document_id")))) throw conflict("ONLINE_RECORD_STOPPED");
        if (request == null || request.userId() == null) throw bad("ONLINE_RECORD_CHAIN_INVALID");
        if (blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        Map<String, Object> step = chainSteps(recordId).stream().filter(s -> Objects.equals(s.get("stepNo"), stepNo)).findFirst().orElseThrow(() -> bad("ONLINE_RECORD_CHAIN_INVALID"));
        if (Boolean.TRUE.equals(step.get("updater"))) throw bad("ONLINE_RECORD_CHAIN_INVALID");
        if (request.userId().equals(step.get("userId"))) throw bad("ONLINE_RECORD_CHAIN_INVALID");
        if (chainSteps(recordId).stream().anyMatch(s -> request.userId().equals(s.get("userId")))) throw bad("ONLINE_RECORD_SIGNER_DUPLICATE");
        requireSigner(request.userId());
        signatures.requireValidToken(actor, request.signatureToken());
        ElectronicSignature signature = signatures.record(actor, request.signatureToken(), "ONLINE_RECORD_SIGNER_REPLACED", ENTITY_TYPE, recordId, String.valueOf(record.get("record_no")),
                request.reason().trim(), String.valueOf(step.get("userName")), "replaced");
        String next = jdbc.queryForObject("select full_name from app_users where id = ?", String.class, request.userId());
        jdbc.update("update online_record_chain_steps set user_id = ? where record_id = ? and step_no = ?", request.userId(), recordId, stepNo);
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_SIGNER_REPLACED", null, null,
                "The signer of box " + stepNo + " was replaced. Reason: " + request.reason().trim(),
                List.of(new AuditTrailChangeResponse("Signature " + step.get("orderNo") + " (box " + stepNo + ")", String.valueOf(step.get("userName")), next)), signature == null ? null : signature.getId());
        // a version waiting for exactly this signature now waits for the new person
        Map<String, Object> waiting = jdbc.queryForList("select id, version_no from online_record_versions where record_id = ? and status = 'PENDING_APPROVAL'", recordId).stream().findFirst().orElse(null);
        if (waiting != null) {
            Map<String, Object> turn = nextStep(waiting.get("id"));
            if (turn != null && Objects.equals(turn.get("stepNo"), stepNo)) {
                tell("online_record.pending_approval", request.userId(), actor, record, "Record to sign",
                        record.get("record_no") + " " + record.get("name") + ", version " + waiting.get("version_no") + " waits for your signature: box " + step.get("stepNo") + ".",
                        "Hồ sơ chờ bạn ký",
                        record.get("record_no") + " " + record.get("name") + ", phiên bản nội dung " + waiting.get("version_no") + " chờ bạn ký: ô " + step.get("stepNo") + ".");
            }
        }
        return get(recordId);
    }

    /**
     * The one who holds a working version gives it to another person who updates the record (the first fills in, the second completes and submits). No signature: a reason and the Audit Trail.
     * What was typed is saved first; the editor session of the one who gave it up is closed, so that nothing more is written under their name.
     */
    public Map<String, Object> handOver(UUID versionId, HandOverRequest request) {
        UserAccount actor = actor();
        Map<String, Object> first = version(versionId);
        UUID recordId = (UUID) first.get("record_id");
        boolean holder = actor.getId().equals(first.get("edited_by")) && isUpdater(recordId, actor.getId()) && has(actor, P_UPDATE);
        if (!holder && !has(actor, P_MANAGE)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        if (request == null || request.toUserId() == null) throw bad("ONLINE_RECORD_UPDATER_INVALID");
        if (blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        if (!"EDITING".equals(first.get("status")) || "SETUP".equals(first.get("kind"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        flushEditor(versionId);
        String[] oldKey = new String[1];
        tx.execute(status -> {
            Map<String, Object> v = lockedVersion(versionId);
            if (!"EDITING".equals(v.get("status")) || "SETUP".equals(v.get("kind"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
            if (request.toUserId().equals(v.get("edited_by")) || !isUpdater(recordId, request.toUserId())) throw bad("ONLINE_RECORD_UPDATER_INVALID");
            requireUpdater(request.toUserId());
            Map<String, Object> record = record(recordId);
            String before = jdbc.queryForObject("select full_name from app_users where id = ?", String.class, v.get("edited_by"));
            String after = jdbc.queryForObject("select full_name from app_users where id = ?", String.class, request.toUserId());
            oldKey[0] = String.valueOf(v.get("edit_key"));
            jdbc.update("update online_record_versions set edited_by = ?, edit_key = ? where id = ?", request.toUserId(), newKey(), versionId);
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_HANDED_OVER", "EDITING", "EDITING",
                    "Working version " + v.get("version_no") + " was handed over. Reason: " + request.reason().trim(),
                    List.of(new AuditTrailChangeResponse("Held by", before, after)));
            tell("online_record.approved", request.toUserId(), actor, record, "Record handed to you",
                    record.get("record_no") + " " + record.get("name") + ": version " + v.get("version_no") + " was handed over to you to complete. Reason: " + request.reason().trim(),
                    "Hồ sơ được bàn giao cho bạn",
                    record.get("record_no") + " " + record.get("name") + ": phiên bản nội dung " + v.get("version_no") + " được bàn giao cho bạn hoàn thành. Lý do: " + request.reason().trim());
            return null;
        });
        onlyOffice.dropSession(oldKey[0]);
        return get(recordId);
    }

    /**
     * The person who updates this record left, or another is given the work: the change is made here, at once, with a reason and a signature. The document is not touched.
     * Refused while the person has an update of this record being worked on, which is discarded or finished first.
     */
    @Transactional
    public Map<String, Object> replaceUpdater(UUID recordId, ReplaceUpdaterRequest request) {
        UserAccount actor = actor();
        requirePermission(actor, P_MANAGE);
        Map<String, Object> record = lockedRecord(recordId);
        if (request == null || request.fromUserId() == null || request.toUserId() == null || request.fromUserId().equals(request.toUserId())) throw bad("ONLINE_RECORD_UPDATER_INVALID");
        if (blank(request.reason())) throw bad("ONLINE_RECORD_REASON_REQUIRED");
        if (isStopped(recordId, effectiveRevision((UUID) record.get("document_id")))) throw conflict("ONLINE_RECORD_STOPPED");
        if (!isUpdater(recordId, request.fromUserId())) throw bad("ONLINE_RECORD_UPDATER_INVALID");
        if (isUpdater(recordId, request.toUserId())) throw bad("ONLINE_RECORD_UPDATER_DUPLICATE");
        requireUpdater(request.toUserId());
        Integer working = jdbc.queryForObject("select count(*) from online_record_versions where record_id = ? and status = 'EDITING' and kind = 'UPDATE' and edited_by = ?", Integer.class, recordId, request.fromUserId());
        if (working != null && working > 0) throw conflict("ONLINE_RECORD_UPDATER_HAS_WORKING_VERSION");
        signatures.requireValidToken(actor, request.signatureToken());
        String before = jdbc.queryForObject("select full_name from app_users where id = ?", String.class, request.fromUserId());
        String after = jdbc.queryForObject("select full_name from app_users where id = ?", String.class, request.toUserId());
        ElectronicSignature signature = signatures.record(actor, request.signatureToken(), "ONLINE_RECORD_UPDATER_REPLACED", ENTITY_TYPE, recordId, String.valueOf(record.get("record_no")),
                request.reason().trim(), before, "replaced");
        jdbc.update("delete from online_record_updaters where record_id = ? and user_id = ?", recordId, request.fromUserId());
        jdbc.update("insert into online_record_updaters(record_id, user_id) values (?, ?)", recordId, request.toUserId());
        audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), recordId, "ONLINE_RECORD_UPDATER_REPLACED", null, null,
                "The person who updates the record was replaced. Reason: " + request.reason().trim(),
                List.of(new AuditTrailChangeResponse("Person who updates", before, after)), signature == null ? null : signature.getId());
        tell("online_record.approved", request.toUserId(), actor, record, "Record assigned to you",
                record.get("record_no") + " " + record.get("name") + ": you now update this record in place of " + before + ". Reason: " + request.reason().trim(),
                "Bạn được giao cập nhật hồ sơ",
                record.get("record_no") + " " + record.get("name") + ": từ nay bạn cập nhật hồ sơ này thay " + before + ". Lý do: " + request.reason().trim());
        return get(recordId);
    }

    /** The file of the approved version as a PDF; only when everybody has signed, and only for those who maintain the record. */
    public byte[] exportPdf(UUID versionId) {
        UserAccount actor = actor();
        Map<String, Object> v = version(versionId);
        Map<String, Object> record = record((UUID) v.get("record_id"));
        UUID documentId = (UUID) record.get("document_id");
        if (!(isUpdater((UUID) record.get("id"), actor.getId()) || has(actor, P_MANAGE))) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        Integer steps = jdbc.queryForObject("select count(*) from online_record_chain_steps where record_id = ?", Integer.class, v.get("record_id"));
        Integer signed = jdbc.queryForObject("select count(*) from online_record_version_signatures where version_id = ?", Integer.class, versionId);
        if (!"ACTIVE".equals(record.get("chain_status")) || !"APPROVED".equals(v.get("status")) || steps == null || steps == 0 || !steps.equals(signed)) throw conflict("ONLINE_RECORD_PDF_NOT_ALLOWED");
        Path local = null;
        try {
            local = Files.createTempFile("record-pdf-", ".docx");
            Files.write(local, read(v));
            byte[] pdf = onlyOffice.convertLocalFileToPdf(local, String.valueOf(v.get("file_name")));
            audit.logAs(actor, ENTITY_TYPE, String.valueOf(record.get("record_no")), (UUID) record.get("id"), "ONLINE_RECORD_PDF_EXPORTED", null, null,
                    "Version " + v.get("version_no") + " exported as PDF", List.of(new AuditTrailChangeResponse("File Checksum (SHA-256)", null, String.valueOf(v.get("sha256")))));
            return pdf;
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to prepare the PDF", ex);
        } finally {
            delete(local);
        }
    }

    public String exportName(UUID versionId) {
        Map<String, Object> v = version(versionId);
        String name = String.valueOf(record((UUID) v.get("record_id")).get("record_no")) + "-v" + v.get("version_no");
        return name + ".pdf";
    }

    // ---------------------------------------------------------------- viewing

    /**
     * The read-only viewer of a version; with a comparison, the marks of what changed since another version of the same record (by default the approved one before it).
     * A working version is shown only to the people who take part. No transaction: a comparison waits for the document server.
     */
    public ObjectNode viewConfig(UUID versionId, boolean compare, UUID baseVersionId) {
        UserAccount actor = actor();
        Map<String, Object> v = version(versionId);
        requireViewable(actor, v);
        String fileName = String.valueOf(v.get("file_name"));
        Map<String, Object> base = compare && "docx".equals(extension(fileName)) ? baseOf(actor, v, baseVersionId) : null;
        if (base == null) return onlyOffice.buildStoredFileViewConfig("online-record", versionId, String.valueOf(v.get("sha256")), fileName, actor);
        UUID comparisonId = comparisonId(base, v);
        // made outside the lock of the map, so that the fetch of another comparison is never held back while this one waits for the document server
        if (!comparisons.containsKey(comparisonId)) comparisons.put(comparisonId, compare(base, v));
        // a comparison must show its marks: the plain viewer shows the final text only, and the reader would not see what changed
        return onlyOffice.buildComparisonViewConfig("online-record-compare", comparisonId, String.valueOf(v.get("sha256")), (UUID) base.get("id"), fileName, actor);
    }

    /** What a version added, changed and removed since another one; the reasons are those given when it was submitted. */
    @Transactional(readOnly = true)
    public Map<String, Object> difference(UUID versionId, UUID baseVersionId) {
        UserAccount actor = actor();
        Map<String, Object> v = version(versionId);
        requireViewable(actor, v);
        Map<String, Object> base = baseOf(actor, v, baseVersionId);
        if (base == null) return Map.of("changes", List.of());
        Map<String, Object> previous = previousApproved(v);
        List<OnlineRecordChanges.Change> kept = previous != null && previous.get("id").equals(base.get("id")) ? changeList(v.get("change_summary")) : null;
        return Map.of("changes", kept != null ? kept : between(base, v));
    }

    private void requireViewable(UserAccount actor, Map<String, Object> v) {
        UUID recordId = (UUID) v.get("record_id");
        UUID documentId = (UUID) record(recordId).get("document_id");
        if (!mayRead(actor, recordId)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        if (!Set.of("APPROVED", "SUPERSEDED").contains(String.valueOf(v.get("status")))
                && !isUpdater(recordId, actor.getId()) && !actor.getId().equals(settingsRow(documentId).get("approver_user_id")) && !isSigner(recordId, actor.getId()) && !has(actor, P_MANAGE)) {
            throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        }
    }

    /** The version to compare with: the one asked for, of the same record and visible to the person, else the approved one before. */
    private Map<String, Object> baseOf(UserAccount actor, Map<String, Object> v, UUID baseVersionId) {
        if (baseVersionId == null) return previousApproved(v);
        Map<String, Object> base = version(baseVersionId);
        if (!base.get("record_id").equals(v.get("record_id")) || base.get("id").equals(v.get("id"))) throw bad("ONLINE_RECORD_INVALID_STATE");
        requireViewable(actor, base);
        return base;
    }

    /** The Audit Trail tab is part of the record screen: whoever may open the record may read it. */
    @Transactional(readOnly = true)
    public boolean canViewAudit(UserAccount actor, UUID recordId) {
        Integer found = jdbc.queryForObject("select count(*) from online_records where id = ?", Integer.class, recordId);
        return found != null && found > 0 && mayRead(actor, recordId);
    }

    // ---------------------------------------------------------------- helpers

    private UserAccount actor() {
        return currentUser.requireCurrentUser();
    }

    private boolean has(UserAccount user, String code) {
        return permissions.hasPermission(user, code);
    }

    private void requirePermission(UserAccount user, String code) {
        if (!has(user, code)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
    }

    private boolean mayRead(UserAccount actor, UUID recordId) {
        if (has(actor, P_VIEW) || has(actor, P_MANAGE) || isUpdater(recordId, actor.getId()) || isSigner(recordId, actor.getId())) return true;
        // an older record: the approver the document named
        UUID documentId = jdbc.queryForList("select document_id from online_records where id = ?", UUID.class, recordId).stream().findFirst().orElse(null);
        return documentId != null && actor.getId().equals(settingsRow(documentId).get("approver_user_id"));
    }

    /** A person who signs a box of the record. */
    private boolean isSigner(UUID recordId, UUID userId) {
        Integer n = jdbc.queryForObject("select count(*) from online_record_chain_steps where record_id = ? and user_id = ?", Integer.class, recordId, userId);
        return n != null && n > 0;
    }

    /** A person named to update the record. */
    private boolean isUpdater(UUID recordId, UUID userId) {
        Integer n = jdbc.queryForObject("select count(*) from online_record_updaters where record_id = ? and user_id = ?", Integer.class, recordId, userId);
        return n != null && n > 0;
    }

    /** A person who can be named to update records: an active account with the permission to update. */
    private void requireUpdater(UUID userId) {
        requireActive(userId);
        UserAccount user = users.findById(userId).orElseThrow(() -> bad("ONLINE_RECORD_PERSON_INACTIVE"));
        if (!has(user, P_UPDATE)) throw bad("ONLINE_RECORD_UPDATER_NOT_PERMITTED");
    }

    /** The record is used only while the Effective revision of the document is the one it was made from (the template of its first version). */
    private boolean isStopped(UUID recordId, Map<String, Object> template) {
        if (template == null) return true;
        String made = jdbc.queryForList("select revision_number from online_record_versions where record_id = ? and version_no = 1", String.class, recordId).stream().findFirst().orElse(null);
        return !Objects.equals(made, String.valueOf(template.get("revision_number")));
    }

    private void requireEditor(UserAccount actor, Map<String, Object> version) {
        // the file in which the boxes are put is the work of the person who manages the record, not of those who update it
        boolean setup = "SETUP".equals(version.get("kind"));
        boolean allowed = setup ? has(actor, P_MANAGE) : isUpdater((UUID) version.get("record_id"), actor.getId()) && has(actor, P_UPDATE);
        if (!actor.getId().equals(version.get("edited_by")) || !allowed) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        if (!"EDITING".equals(version.get("status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
    }

    private void requireDecider(UserAccount actor, Map<String, Object> version, Map<String, Object> record) {
        if (!actor.getId().equals(settingsRow((UUID) record.get("document_id")).get("approver_user_id"))) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
        if (actor.getId().equals(version.get("edited_by"))) throw new AccessDeniedException("ONLINE_RECORD_APPROVER_IS_EDITOR");
        if (!"PENDING_APPROVAL".equals(version.get("status"))) throw conflict("ONLINE_RECORD_INVALID_STATE");
        if (!has(actor, P_APPROVE)) throw new AccessDeniedException("ONLINE_RECORD_ACCESS_DENIED");
    }

    private void requireActive(UUID userId) {
        Integer n = jdbc.queryForObject("select count(*) from app_users where id = ? and status = 'Active'", Integer.class, userId);
        if (n == null || n == 0) throw bad("ONLINE_RECORD_PERSON_INACTIVE");
    }

    private Map<String, Object> document(UUID documentId) {
        return jdbc.queryForList("select id, document_number, document_name from documents where id = ?", documentId).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_NOT_FOUND"));
    }

    private Map<String, Object> record(UUID recordId) {
        return jdbc.queryForList("select r.*, d.document_number, d.document_name, u.full_name as created_by_name from online_records r join documents d on d.id = r.document_id join app_users u on u.id = r.created_by where r.id = ?", recordId)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_NOT_FOUND"));
    }

    private Map<String, Object> lockedRecord(UUID recordId) {
        jdbc.queryForList("select id from online_records where id = ? for update", recordId);
        return record(recordId);
    }

    private Map<String, Object> version(UUID versionId) {
        return jdbc.queryForList("select * from online_record_versions where id = ?", versionId).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_NOT_FOUND"));
    }

    private Map<String, Object> lockedVersion(UUID versionId) {
        return jdbc.queryForList("select * from online_record_versions where id = ? for update", versionId).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_NOT_FOUND"));
    }

    private Map<String, Object> previousApproved(Map<String, Object> version) {
        return jdbc.queryForList("select * from online_record_versions where record_id = ? and version_no < ? and status in ('APPROVED', 'SUPERSEDED') order by version_no desc limit 1",
                version.get("record_id"), version.get("version_no")).stream().findFirst().orElse(null);
    }

    /** The Effective revision of the document and its source file; null when there is none or it is not a Word or Excel file. */
    private Map<String, Object> effectiveRevision(UUID documentId) {
        return jdbc.queryForList("select id, revision_number, file_name, file_path from document_revisions where document_id = ? and status_code = 'EFFECTIVE' and file_path is not null order by effective_date desc nulls last limit 1", documentId)
                .stream().filter(r -> EXTENSIONS.contains(extension(String.valueOf(r.get("file_name"))))).findFirst().orElse(null);
    }

    private byte[] templateBytes(Map<String, Object> template) {
        try {
            return files.readFile(String.valueOf(template.get("file_path")));
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_FILE_UNAVAILABLE");
        }
    }

    private void insertVersion(UserAccount actor, UUID recordId, int number, String status, Map<String, Object> layout, byte[] bytes) {
        insertVersion(actor, recordId, number, status, "UPDATE", layout, bytes);
    }

    private void insertVersion(UserAccount actor, UUID recordId, int number, String status, String kind, Map<String, Object> layout, byte[] bytes) {
        String fileName = String.valueOf(layout.get("file_name"));
        FileStorageService.StorageWriteResult stored = store(recordId, number, fileName, bytes);
        jdbc.update("""
            insert into online_record_versions(id, record_id, version_no, status, kind, revision_id, revision_number, file_name, storage_provider, stored_path, sha256, base_sha256, edit_key, edited_by)
            values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, UUID.randomUUID(), recordId, number, status, kind, layout.get("id"), layout.get("revision_number"), fileName, stored.provider(), stored.storedPath(), sha256(bytes), sha256(bytes), newKey(), actor.getId());
    }

    /** Every write is a new object: nothing that was stored is written over. */
    private FileStorageService.StorageWriteResult store(UUID recordId, int number, String fileName, byte[] bytes) {
        try {
            // filled forms: the FORMS domain of object storage, which backup and restore already cover
            String key = "forms/online-records/" + recordId + "/v" + number + "-" + UUID.randomUUID() + "." + extension(fileName);
            return files.storeReportArtifact(key, new ByteArrayInputStream(bytes), "application/octet-stream");
        } catch (IOException ex) {
            throw new IllegalStateException("ONLINE_RECORD_FILE_STORE_FAILED", ex);
        }
    }

    private byte[] read(Map<String, Object> version) {
        try {
            byte[] bytes = files.readReportArtifact(String.valueOf(version.get("storage_provider")), String.valueOf(version.get("stored_path")));
            if (!sha256(bytes).equals(version.get("sha256"))) throw conflict("ONLINE_RECORD_FILE_INTEGRITY_FAILED");
            return bytes;
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "ONLINE_RECORD_FILE_UNAVAILABLE");
        }
    }

    /** Only the person who must act, or who waits for the answer, is told; after the transaction, and never failing it. */
    private void tell(String event, UUID recipientId, UserAccount sender, Map<String, Object> record, String title, String message, String titleVi, String messageVi) {
        if (recipientId == null || recipientId.equals(sender.getId())) return;
        UserAccount recipient = users.findById(recipientId).orElse(null);
        if (recipient == null) return;
        Map<String, String> variables = NotificationDispatcher.noticeVariables(title, message, "/documents/online-records/" + record.get("id") + "/work");
        Map<String, String> vietnamese = NotificationDispatcher.noticeVariables(titleVi, messageVi, null);
        variables.put("titleVi", vietnamese.get("title"));
        variables.put("messageVi", vietnamese.get("message"));
        Runnable send = () -> {
            try {
                notifications.dispatchIndependently(event, List.of(recipient), variables);
            } catch (RuntimeException failure) {
                log.warn("Notice {} was not delivered: {}", event, failure.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }

    private static void delete(Path path) {
        if (path == null) return;
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // a temporary copy; the system cleans the temporary folder
        }
    }

    private static String newKey() {
        return "olr" + UUID.randomUUID().toString().replace("-", "");
    }

    private static String extension(String fileName) {
        int dot = fileName == null ? -1 : fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static ResponseStatusException bad(String code) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, code);
    }

    private static ResponseStatusException conflict(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT, code);
    }
}
