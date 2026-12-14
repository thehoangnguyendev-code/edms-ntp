package com.eqms.service;

import com.eqms.util.DateTimeFormatUtils;
import com.eqms.entity.UserAccount;
import com.eqms.entity.DocumentRecord;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.UserAccountRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.support.CronExpression;
import com.eqms.entity.UserStatus;

import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.io.ByteArrayOutputStream;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import java.util.*;

/**
 * Controlled entry point for the report platform. This intentionally accepts only
 * definition-owned parameters; it never accepts SQL, arbitrary fields or joins.
 * Rendering workers consume the queued immutable snapshots in report_runs.
 */
@Service
public class ReportPlatformService {
    private final JdbcTemplate jdbc;
    private final com.eqms.service.authorization.ShadowGuard shadow;
    private final ObjectMapper objectMapper;
    private final PermissionEvaluationService permissions;
    private final DocumentRecordRepository documents;
    private final UserAccountRepository users;
    private final DocumentAuthorizationService documentAuthorization;
    private final FileStorageService fileStorage;
    private final AuditTrailService auditTrail;
    private com.eqms.service.report.ReportTemplateService templates;
    private com.eqms.service.report.ReportArtifactPublisher publisher;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ObjectNumberService numbers;
    private com.eqms.service.report.ReportWordService words;
    private com.eqms.service.report.ReportRunLeaseService runLeases;
    private VerifiedDownloadService verifiedDownloads;
    @org.springframework.beans.factory.annotation.Autowired
    public void configureVerifiedDownloads(VerifiedDownloadService verifiedDownloads) {this.verifiedDownloads=verifiedDownloads;}
    @org.springframework.beans.factory.annotation.Autowired
    public void configureRunLeases(com.eqms.service.report.ReportRunLeaseService runLeases) { this.runLeases=runLeases; }
    @org.springframework.beans.factory.annotation.Autowired
    public void configureWords(com.eqms.service.report.ReportWordService words) {this.words=words;}
    @org.springframework.beans.factory.annotation.Autowired
    public void configurePublisher(com.eqms.service.report.ReportArtifactPublisher publisher) { this.publisher = publisher; }

    private SecurityChangeSignatureService signatures;
    /** Meaning of the electronic signature for releasing a legal hold (seeded by V579). */
    public static final String MEANING_LEGAL_HOLD_RELEASE = "REPORT_LEGAL_HOLD_RELEASE";
    /** REPORT-RUN-SIGNATURE-2026-11-12: the person who requests a run of a type that needs it signs the request. */
    public static final String MEANING_RUN_REQUEST = "REPORT_RUN_REQUESTED";
    @org.springframework.beans.factory.annotation.Autowired
    public void configureSignatures(SecurityChangeSignatureService signatures) { this.signatures = signatures; }

    @org.springframework.beans.factory.annotation.Autowired
    public void configureTemplates(com.eqms.service.report.ReportTemplateService templates) {
        this.templates = templates;
    }

    private com.eqms.service.report.ReportDeliveryService delivery;
    private com.eqms.service.report.ReportPreviewFileService previewFiles;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void configurePreviewFiles(com.eqms.service.report.ReportPreviewFileService previewFiles) { this.previewFiles = previewFiles; }
    /** Notices for completed scheduled runs and suspended schedules (REPORT-NOTIFICATION-CHANNEL-2026-10-14). */
    @org.springframework.beans.factory.annotation.Autowired
    public void configureDelivery(com.eqms.service.report.ReportDeliveryService delivery) { this.delivery = delivery; }

    /** Without the shadow of the Hybrid engine (the services are built this way in unit tests; Spring uses the constructor below). */
    public ReportPlatformService(JdbcTemplate jdbc, ObjectMapper objectMapper, PermissionEvaluationService permissions, DocumentRecordRepository documents, UserAccountRepository users, DocumentAuthorizationService documentAuthorization, FileStorageService fileStorage, AuditTrailService auditTrail) {
        this(jdbc, objectMapper, permissions, documents, users, documentAuthorization, fileStorage, auditTrail, new com.eqms.service.authorization.ShadowGuard(null));
    }

    @org.springframework.beans.factory.annotation.Autowired
    public ReportPlatformService(JdbcTemplate jdbc, ObjectMapper objectMapper, PermissionEvaluationService permissions, DocumentRecordRepository documents, UserAccountRepository users, DocumentAuthorizationService documentAuthorization, FileStorageService fileStorage, AuditTrailService auditTrail,
            com.eqms.service.authorization.ShadowGuard shadow) {
        this.shadow = shadow;
        this.jdbc = jdbc; this.objectMapper = objectMapper; this.permissions = permissions; this.documents=documents; this.users=users; this.documentAuthorization=documentAuthorization; this.fileStorage=fileStorage; this.auditTrail=auditTrail;
    }

    public List<Map<String, Object>> catalog(UserAccount actor) {
        require(actor, "reports.catalog.view", "report.module.view");
        List<Map<String,Object>> available = new ArrayList<>();
        int page=1;
        Map<String,Object> result;
        do {
            result=templates.catalog(actor,"",page++,"displayName","asc");
            List<Map<String,Object>> batch=objectMapper.convertValue(result.get("data"),objectMapper.getTypeFactory().constructCollectionType(List.class,Map.class));
            available.addAll(batch);
            if (batch.size()<10) break;
        } while (available.size()<((Number)((Map<?,?>)result.get("pagination")).get("total")).longValue());
        return available;
    }

    public List<Map<String,Object>> configuration(UserAccount actor) {
        require(actor,"reports.definition.view");
        return jdbc.queryForList("select d.code, d.display_name as \"displayName\", d.description, d.category, d.classification, d.active, d.definition_version as \"definitionVersion\", d.allowed_formats as \"allowedFormats\", d.limits, d.access_policy as \"accessPolicy\", d.delivery_policy as \"deliveryPolicy\", d.retention_policy_id as \"retentionPolicyId\", rp.name as \"retentionPolicyName\", rp.retention_days as \"retentionDays\", d.updated_at as \"updatedAt\" from report_definitions d left join retention_policies rp on rp.id=d.retention_policy_id order by d.category, d.display_name");
    }
    public Map<String,Object> configurationDetail(UserAccount actor, String code) {
        require(actor,"reports.definition.view");
        Map<String,Object> result=new LinkedHashMap<>(jdbc.queryForMap("select d.code, d.display_name as \"displayName\", d.description, d.category, d.classification, d.active, d.definition_version as \"definitionVersion\", d.allowed_formats as \"allowedFormats\", d.limits, d.access_policy as \"accessPolicy\", d.delivery_policy as \"deliveryPolicy\", d.retention_policy_id as \"retentionPolicyId\", rp.name as \"retentionPolicyName\", rp.retention_days as \"retentionDays\" from report_definitions d left join retention_policies rp on rp.id=d.retention_policy_id where d.code=?",code));
        result.put("fields",jdbc.queryForList("select field_code as code, display_name as name, field_type as type, allowed, default_selected as \"defaultSelected\", required, display_order as \"order\" from report_definition_fields where definition_code=? order by display_order",code));
        return result;
    }
    public void updateConfiguration(UserAccount actor, String code, Map<String,Object> update) {
        requireVersionedTemplateEndpoint(code);
        require(actor,"reports.definition.manage");
        String reason=String.valueOf(update.getOrDefault("reason","")).trim(); if(reason.isEmpty()) throw new IllegalArgumentException("A reason is required for report configuration changes");
        // REPORT-FILE-RETENTION-PERMANENT-2026-10-14: report files are kept permanently, so no retention period can be attached.
        if (update.get("retentionPolicyId") != null && !String.valueOf(update.get("retentionPolicyId")).isBlank())
            throw new IllegalArgumentException("REPORT_RETENTION_PERMANENT");
        Map<String,Object> before=configurationDetail(actor,code);
        UUID retentionPolicyId = null;
        boolean replaceRetentionPolicy = update.containsKey("retentionPolicyId");
        if (replaceRetentionPolicy && update.get("retentionPolicyId") != null && !String.valueOf(update.get("retentionPolicyId")).isBlank()) {
            retentionPolicyId = UUID.fromString(String.valueOf(update.get("retentionPolicyId")));
            Integer activePolicy = jdbc.queryForObject("select count(*) from retention_policies where id=? and is_active=true", Integer.class, retentionPolicyId);
            if (activePolicy == null || activePolicy != 1) throw new IllegalArgumentException("Retention policy must be active");
        }
        jdbc.update("update report_definitions set display_name=coalesce(?,display_name), description=coalesce(?,description), category=coalesce(?,category), classification=coalesce(?,classification), active=coalesce(?,active), retention_policy_id=case when ? then cast(? as uuid) else retention_policy_id end, updated_at=now(), definition_version=definition_version+1 where code=?",update.get("displayName"),update.get("description"),update.get("category"),update.get("classification"),update.get("active"),replaceRetentionPolicy,retentionPolicyId,code);
        Map<String,Object> after=configurationDetail(actor,code);
        jdbc.update("insert into report_definition_versions(definition_code,version,snapshot,reason,changed_by_user_id) values(?,?,cast(? as jsonb),?,?)",code,after.get("definitionVersion"),objectMapper.valueToTree(after).toString(),reason,actor.getId());
        auditTrail.logAs(actor, "REPORT_DEFINITION", code, UUID.nameUUIDFromBytes(code.getBytes(StandardCharsets.UTF_8)), "REPORT_CONFIGURATION_UPDATED", null, null, "Report definition configuration changed: " + reason,
                com.eqms.util.AuditChanges.with("Reason for Change", reason, com.eqms.util.AuditChanges.diff(before, after).toArray(com.eqms.dto.audittrail.AuditTrailChangeResponse[]::new)));
    }
    public void updateFields(UserAccount actor, String code, Map<String,Object> request) {
        requireVersionedTemplateEndpoint(code);
        require(actor,"reports.definition.manage");
        String reason=String.valueOf(request.getOrDefault("reason","")).trim(); if(reason.isEmpty()) throw new IllegalArgumentException("A reason is required for report field changes");
        Object raw=request.get("fields"); if (!(raw instanceof List<?> fields)) throw new IllegalArgumentException("fields is required");
        Map<String,Object> before=configurationDetail(actor,code);
        for (Object item: fields) { if (!(item instanceof Map<?,?> map)) throw new IllegalArgumentException("Invalid field payload"); String field=String.valueOf(map.get("code")); Object rawOrder=map.get("order"); int order=rawOrder instanceof Number number ? number.intValue() : 0; boolean allowed=Boolean.TRUE.equals(map.get("allowed")); boolean required=Boolean.TRUE.equals(map.get("required")); boolean selected=required || Boolean.TRUE.equals(map.get("defaultSelected")); int updated=jdbc.update("update report_definition_fields set allowed=?, default_selected=?, required=?, display_order=? where definition_code=? and field_code=?",allowed,selected,required,order,code,field); if(updated!=1) throw new IllegalArgumentException("REPORT_FIELD_NOT_ALLOWED"); }
        jdbc.update("update report_definitions set definition_version=definition_version+1, updated_at=now() where code=?",code);
        Map<String,Object> after=configurationDetail(actor,code);
        jdbc.update("insert into report_definition_versions(definition_code,version,snapshot,reason,changed_by_user_id) values(?,?,cast(? as jsonb),?,?)",code,after.get("definitionVersion"),objectMapper.valueToTree(after).toString(),reason,actor.getId());
        auditTrail.logAs(actor, "REPORT_DEFINITION", code, UUID.nameUUIDFromBytes(code.getBytes(StandardCharsets.UTF_8)), "REPORT_FIELDS_UPDATED", null, null, "Report field defaults changed: " + reason,
                com.eqms.util.AuditChanges.with("Reason for Change", reason, com.eqms.util.AuditChanges.diff(before, after).toArray(com.eqms.dto.audittrail.AuditTrailChangeResponse[]::new)));
    }
    public List<Map<String,Object>> configurationHistory(UserAccount actor, String code) {
        templates.require(actor,"reports.definition.view");
        require(actor,"reports.definition.view");
        return jdbc.queryForList("select version, reason, changed_by_user_id as \"changedByUserId\", created_at as \"createdAt\" from report_definition_versions where definition_code=? order by version desc", code);
    }

    public List<Map<String,Object>> schedules(UserAccount actor) {
        require(actor, "reports.schedule.view", "report.module.view");
        boolean manageAll = permissions.hasPermission(actor, "reports.schedule.manage");
        String scope = manageAll ? "" : "where s.creator_user_id=? ";
        return jdbc.queryForList("select s.id, s.schedule_number as \"scheduleNumber\", s.name, s.definition_code as \"definitionCode\", s.cron_expression as \"cronExpression\", s.requested_format as format, s.status, s.active, s.next_run_at as \"nextRunAt\", s.last_run_at as \"lastRunAt\", s.creator_user_id as \"creatorUserId\", s.owner_user_id as \"ownerUserId\", ou.full_name as \"ownerName\" from report_schedules s left join app_users ou on ou.id = s.owner_user_id " + scope + "order by s.next_run_at nulls last, s.created_at desc", manageAll ? new Object[]{} : new Object[]{actor.getId()});
    }

    /** Delivery log for Report Administration (REPORT-NOTIFICATION-CHANNEL-2026-10-14): every notice attempt, newest first, paged on the server. */
    /** Legal holds in force (REPORT-LIST-STANDARD-2026-10-14): search, sort and paging on the server. Shown to people who manage retention. */
    public Map<String,Object> legalHolds(UserAccount actor, String search, String sortBy, String sortDirection, int page, int limit) {
        require(actor, "reports.retention.manage", "report.module.export");
        int safeLimit = Math.min(Math.max(limit, 1), 100); int safePage = Math.max(page, 1);
        String term = "%" + (search == null ? "" : search.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")) + "%";
        String from = " from report_artifacts a join report_runs r on r.id = a.run_id left join app_users u on u.id = r.requester_user_id";
        String where = " where a.legal_hold = true and (eqms_fold(coalesce(r.report_title, r.definition_code)) like eqms_fold(?) or eqms_fold(a.generated_filename) like eqms_fold(?))";
        long total = jdbc.queryForObject("select count(*)" + from + where, Long.class, term, term);
        String orderColumn = switch (sortBy == null ? "heldAt" : sortBy) {
            case "report" -> "coalesce(r.report_title, r.definition_code)";
            case "fileName" -> "a.generated_filename";
            case "requester" -> "u.full_name";
            default -> "held.created_at";
        };
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        String held = " left join lateral (select e.created_at, e.detail from report_run_events e where e.run_id = a.run_id and e.event_type = 'LEGAL_HOLD_APPLIED' and e.detail->>'artifactId' = cast(a.id as text) order by e.created_at desc, e.id desc limit 1) held on true";
        List<Map<String,Object>> rows = jdbc.queryForList("select a.id as \"artifactId\", a.run_id as \"runId\", coalesce(r.report_title, r.definition_code) as \"report\", a.generated_filename as \"fileName\", a.format, u.full_name as \"requester\", held.created_at as \"heldAt\", held.detail->>'reason' as \"reason\", (select x.full_name from app_users x where x.id = cast(held.detail->>'actorId' as uuid)) as \"heldBy\""
                + from + held + where + " order by " + orderColumn + " " + direction + " nulls last, a.id limit ? offset ?", term, term, safeLimit, (safePage - 1) * safeLimit);
        return Map.of("data", rows, "pagination", Map.of("page", safePage, "limit", safeLimit, "total", total, "totalPages", (total + safeLimit - 1) / safeLimit));
    }

    /** Delivery log with the list standard: search by recipient or schedule, channel, status, sort on the server, paged. */
    public Map<String,Object> deliveries(UserAccount actor, String search, String channel, String status, String sortBy, String sortDirection, int page, int limit) {
        require(actor, "reports.schedule.manage", "report.module.export");
        int safeLimit = Math.min(Math.max(limit, 1), 100); int safePage = Math.max(page, 1);
        String term = "%" + (search == null ? "" : search.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")) + "%";
        String where = "where (eqms_fold(coalesce(u.full_name,'')) like eqms_fold(?) or eqms_fold(coalesce(s.name,'')) like eqms_fold(?))";
        List<Object> args = new ArrayList<>(List.of(term, term));
        if (channel != null && !channel.isBlank()) { where += " and a.channel = ?"; args.add(channel.trim()); }
        if (status != null && !status.isBlank()) { where += " and a.status = ?"; args.add(status.trim()); }
        String orderColumn = switch (sortBy == null ? "createdAt" : sortBy) {
            case "channel" -> "a.channel";
            case "status" -> "a.status";
            case "recipientName" -> "u.full_name";
            case "scheduleName" -> "s.name";
            default -> "a.created_at";
        };
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        String from = " from report_delivery_attempts a left join report_schedules s on s.id = a.schedule_id left join app_users u on u.id = a.recipient_user_id " + where;
        long total = jdbc.queryForObject("select count(*)" + from, Long.class, args.toArray());
        List<Object> dataArgs = new ArrayList<>(args); dataArgs.add(safeLimit); dataArgs.add((safePage - 1) * safeLimit);
        List<Map<String,Object>> rows = jdbc.queryForList("select a.id, a.created_at as \"createdAt\", a.channel, a.event_code as \"eventCode\", a.status, a.reason_code as \"reasonCode\", a.run_id as \"runId\", s.name as \"scheduleName\", u.full_name as \"recipientName\"" + from + " order by " + orderColumn + " " + direction + ", a.id " + direction + " limit ? offset ?", dataArgs.toArray());
        return Map.of("data", rows, "pagination", Map.of("page", safePage, "limit", safeLimit, "total", total, "totalPages", (total + safeLimit - 1) / safeLimit));
    }

    public List<Map<String,Object>> recipientCandidates(UserAccount actor, String search) {
        require(actor, "reports.schedule.manage", "report.module.export");
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        return jdbc.queryForList("select id, full_name as \"fullName\", employee_code as \"employeeCode\", email, department, business_unit as \"businessUnit\" from app_users where status='Active' and (eqms_fold(full_name) like eqms_fold(?) or eqms_fold(employee_code) like eqms_fold(?) or eqms_fold(email) like eqms_fold(?)) order by full_name limit 30", term, term, term).stream().filter(candidate -> users.findById(UUID.fromString(candidate.get("id").toString())).map(this::hasArtifactDownloadPermission).orElse(false)).toList();
    }

    /**
     * The people who may be chosen as recipients of a scheduled report: active people who hold a permission to download report files (through an active access profile and
     * an active permission set), found by name, user name, employee code or e-mail, narrowed to a business unit and a department, paged by the server like the people of a Training.
     */
    private static final String ELIGIBLE_RECIPIENT = " u.status='Active' and exists (select 1 from user_access_profiles uap join roles r on r.id=uap.access_profile_id and r.is_active=true"
            + " join access_profile_permission_sets aps on aps.access_profile_id=r.id join permission_sets ps on ps.id=aps.permission_set_id and ps.active=true"
            + " join permission_set_items i on i.permission_set_id=ps.id join permissions p on p.id=i.permission_id"
            + " where uap.user_id=u.id and p.code in ('reports.artifact.download','report.module.export'))";

    public Map<String,Object> recipientPeople(UserAccount actor, String search, String businessUnit, String department, int page, int limit) {
        require(actor, "reports.schedule.manage", "report.module.export");
        String text = search == null ? "" : search.trim();
        if (text.length() > 200) throw new IllegalArgumentException("REPORT_SEARCH_TOO_LONG");
        String like = "%" + text.toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        StringBuilder where = new StringBuilder(" where" + ELIGIBLE_RECIPIENT
                + " and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(u.username) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.email,'')) like eqms_fold(?) escape '\\')");
        List<Object> args = new ArrayList<>(List.of(like, like, like, like));
        if (businessUnit != null && !businessUnit.isBlank()) { where.append(" and u.business_unit=?"); args.add(businessUnit); }
        if (department != null && !department.isBlank()) { where.append(" and u.department=?"); args.add(department); }
        Long total = jdbc.queryForObject("select count(*) from app_users u" + where, Long.class, args.toArray());
        int safePage = Math.max(1, page);
        int size = Math.min(50, Math.max(1, limit));
        args.add(size);
        args.add((long) (safePage - 1) * size);
        List<Map<String,Object>> data = jdbc.queryForList("select u.id, u.full_name as \"fullName\", u.username, u.email, u.employee_code as \"employeeCode\", u.department, u.position, u.business_unit as \"businessUnit\", u.avatar from app_users u"
                + where + " order by lower(u.full_name), u.id limit ? offset ?", args.toArray());
        long count = total == null ? 0 : total;
        return Map.of("data", data, "pagination", Map.of("page", safePage, "limit", size, "total", count, "totalPages", Math.max(1, (int) Math.ceil((double) count / size))));
    }

    /** The business units or departments of the people who may be chosen, with how many each holds: the choices that narrow the list. */
    public List<Map<String,Object>> recipientGroups(UserAccount actor, String by) {
        require(actor, "reports.schedule.manage", "report.module.export");
        String column = switch (by == null ? "" : by) {
            case "BUSINESS_UNIT" -> "u.business_unit";
            case "DEPARTMENT" -> "u.department";
            default -> throw new IllegalArgumentException("REPORT_FILTER_NOT_ALLOWED");
        };
        return jdbc.queryForList("select " + column + " as name, count(*) as total from app_users u where" + ELIGIBLE_RECIPIENT + " and " + column + " is not null and trim(" + column + ") <> '' group by " + column + " order by " + column);
    }

    @org.springframework.transaction.annotation.Transactional
    public UUID createSchedule(UserAccount actor, ScheduleRequest request) {
        templates.require(actor,"reports.schedule.manage","report.module.export");
        require(actor, "reports.schedule.manage", "report.module.export");
        if (request == null || request.name() == null || request.name().isBlank() || request.definitionCode() == null || request.definitionCode().isBlank()) throw new IllegalArgumentException("Schedule name and definition are required");
        CronExpression cron = parseCron(request.cronExpression());
        Map<String,Object> definition = jdbc.queryForMap("select * from report_definitions where code=? and active=true", request.definitionCode());
        String format = request.format() == null ? "CSV" : request.format().toUpperCase(Locale.ROOT);
        validateFormat(definition, format); validateFields(request.definitionCode(), request.fields());
        // A scheduled run has nobody to sign it, so a type whose runs are signed cannot be scheduled (REPORT-RUN-SIGNATURE-2026-11-12).
        if (templates.runNeedsSignature(String.valueOf(definition.get("source_code")))) throw new IllegalArgumentException("REPORT_SIGNED_TYPE_NOT_SCHEDULABLE");
        var filters=new LinkedHashMap<>(request.parameters()==null?Map.of():request.parameters());filters.remove("definitionVersion");
        Object title=filters.remove("reportTitle");com.eqms.service.report.ReportTemplateService.validatedTitle(title,String.valueOf(definition.get("display_name")));
        var accepted=templates.snapshot(actor,request.definitionCode(),new com.eqms.service.report.ReportTemplateService.Criteria(null,request.fields(),filters,null,"asc"));
        // A schedule runs without anyone watching, so it is never Full: it needs a filter (REPORT-FULL-RUN-2026-11-12).
        templates.requireNarrowing(accepted.path("definition").path("sourceCode").asText(), filters, false);
        List<UUID> recipients = request.recipientUserIds() == null ? List.of() : request.recipientUserIds().stream().distinct().toList();
        if(request.name().length()>255||recipients.size()>templates.maxScheduleRecipients()||recipients.contains(null))throw new IllegalArgumentException("REPORT_SCHEDULE_INVALID");
        for (UUID recipientId : recipients) {
            UserAccount recipient = users.findById(recipientId).orElseThrow(() -> new IllegalArgumentException("Recipient does not exist"));
            if (recipient.getStatus() != UserStatus.Active || !hasArtifactDownloadPermission(recipient)) throw new IllegalArgumentException("Schedule recipients must be active users with report download permission");
        }
        Instant next = nextOccurrence(cron); if (next == null) throw new IllegalArgumentException("Cron expression has no future occurrence");
        UUID id = UUID.randomUUID(); JsonNode snapshot = objectMapper.valueToTree(Map.of("creatorId", actor.getId().toString(), "definitionVersion", definition.get("definition_version"), "capturedAt", Instant.now().toString()));
        String scheduleNumber = numbers == null ? null : numbers.allocate(ObjectNumberService.SCHEDULED_REPORT);
        jdbc.update("insert into report_schedules(id,definition_code,creator_user_id,owner_user_id,name,cron_expression,requested_format,parameters,selected_fields,authorization_snapshot,next_run_at,schedule_number) values(?,?,?,?,?,?,?,cast(? as jsonb),cast(? as jsonb),cast(? as jsonb),?,?)", id, request.definitionCode(), actor.getId(), actor.getId(),request.name().trim(), request.cronExpression().trim(), format, safeJson(request.parameters()).toString(), accepted.path("fields").toString(), snapshot.toString(), java.sql.Timestamp.from(next), scheduleNumber);
        for (UUID recipient : recipients) jdbc.update("insert into report_schedule_recipients(schedule_id,user_id) values(?,?)", id, recipient);
        auditTrail.logAs(actor, "REPORT_SCHEDULE", scheduleNumber != null ? scheduleNumber : request.name().trim(), id, "REPORT_SCHEDULE_CREATED", null, "ACTIVE", "Scheduled report \"" + request.name().trim() + "\" created for " + request.definitionCode(),
                com.eqms.util.AuditChanges.diff(null, createdScheduleValues(request, format, filters, recipients)));
        return id;
    }

    /** What a new schedule was set up with, under the names an edit of it uses (ReportScheduleAdministrationService.auditValues): people by name. */
    private Map<String,Object> createdScheduleValues(ScheduleRequest request, String format, Map<String,Object> filters, List<UUID> recipients) {
        Map<String,Object> values = new LinkedHashMap<>();
        values.put("name", request.name().trim());
        values.put("report", request.definitionCode());
        values.put("schedule", request.cronExpression());
        values.put("format", format);
        values.put("parameters", filters);
        values.put("fields", request.fields() == null ? List.of() : request.fields());
        values.put("recipients", recipients.stream().map(id -> users.findById(id).map(UserAccount::getFullName).orElse(null)).filter(java.util.Objects::nonNull).sorted().toList());
        return values;
    }

    /** What the audit trail names a schedule by: its number (its name for a schedule made before numbers existed); the identifier stays in its own column. */
    private String scheduleName(UUID id) {
        return jdbc.query("select coalesce(schedule_number, name) from report_schedules where id=?", rs -> rs.next() ? rs.getString(1) : "Scheduled report", id);
    }
    public void pauseSchedule(UserAccount actor, UUID id) {
        shadow.run(actor, "REPORT_SCHEDULE", id, "PAUSE", com.eqms.service.authorization.ShadowGuard::isDenial, () -> pauseScheduleInner(actor, id));
    }

    private void pauseScheduleInner(UserAccount actor, UUID id) { updateScheduleStatus(actor, id, false, "PAUSED"); }
    public void resumeSchedule(UserAccount actor, UUID id) {
        shadow.run(actor, "REPORT_SCHEDULE", id, "RESUME", com.eqms.service.authorization.ShadowGuard::isDenial, () -> resumeScheduleInner(actor, id));
    }

    private void resumeScheduleInner(UserAccount actor, UUID id) {
        requireScheduleExists(id);
        Map<String,Object> row = jdbc.queryForMap("select cron_expression from report_schedules where id=?", id);
        Instant next = nextOccurrence(parseCron(String.valueOf(row.get("cron_expression")))); if (next == null) throw new IllegalArgumentException("Cron expression has no future occurrence");
        jdbc.update("update report_schedules set active=true,status='ACTIVE',next_run_at=?,updated_at=now() where id=?", java.sql.Timestamp.from(next), id);
        auditTrail.logAs(actor, "REPORT_SCHEDULE", scheduleName(id), id, "REPORT_SCHEDULE_RESUMED", null, "ACTIVE", "Scheduled report resumed");
    }
    public void deleteSchedule(UserAccount actor, UUID id) {
        shadow.run(actor, "REPORT_SCHEDULE", id, "DELETE", com.eqms.service.authorization.ShadowGuard::isDenial, () -> deleteScheduleInner(actor, id));
    }

    private void deleteScheduleInner(UserAccount actor, UUID id) { requireScheduleExists(id); String deletedName=scheduleName(id); jdbc.update("delete from report_schedules where id=?",id); auditTrail.logAs(actor, "REPORT_SCHEDULE", deletedName, id, "REPORT_SCHEDULE_DELETED", null, null, "Scheduled report deleted",
                java.util.List.of(com.eqms.util.AuditChanges.of("Schedule",deletedName,null))); }
    private void updateScheduleStatus(UserAccount actor, UUID id, boolean active, String status) { requireScheduleExists(id); jdbc.update("update report_schedules set active=?,status=?,updated_at=now() where id=?",active,status,id); auditTrail.logAs(actor, "REPORT_SCHEDULE", scheduleName(id), id, "REPORT_SCHEDULE_" + status, null, status, "Scheduled report status changed"); }
    // Who may manage a schedule (the manage or the export permission, and either every schedule or its creator) is decided by the Hybrid engine (ShadowGuard, REPORT_SCHEDULE, relation MAY_MANAGE);
    // what stays here is that the schedule exists.
    private void requireScheduleExists(UUID id) {
        try {
            jdbc.queryForMap("select creator_user_id from report_schedules where id=?", id);
        } catch (org.springframework.dao.EmptyResultDataAccessException notFound) {
            throw new IllegalArgumentException("Report schedule not found");
        }
    }
    private CronExpression parseCron(String value) { try { return CronExpression.parse(value == null ? "" : value.trim()); } catch (Exception invalid) { throw new IllegalArgumentException("Invalid cron expression"); } }
    private Instant nextOccurrence(CronExpression cron) { var next=cron.next(java.time.ZonedDateTime.now(DateTimeFormatUtils.ZONE)); return next==null?null:next.toInstant(); }

    /** The part of the Audit Trail text that names the sensitive columns a run exports; empty when it exports none (REPORT-FIELD-CATALOG-2026-11-15). */
    public static String sensitiveNote(List<String> labels) {
        return labels.isEmpty() ? "" : "; exports sensitive columns: " + String.join(", ", labels);
    }

    @org.springframework.transaction.annotation.Transactional
    public UUID queueRun(UserAccount actor, RunRequest request, String idempotencyKey) {
        require(actor, "reports.run.create", "report.module.export");
        if (request == null) throw new IllegalArgumentException("REPORT_REQUEST_REQUIRED");
        jdbc.queryForMap("select code from report_definitions where code=? for share",request.definitionCode());
        Map<String,Object> filters = new LinkedHashMap<>(request.parameters() == null ? Map.of() : request.parameters());
        Object version = filters.remove("definitionVersion");
        Object requestedTitle=filters.remove("reportTitle");
        List<Map<String,String>> sorting = request.sort() == null ? List.of() : request.sort();
        if (sorting.size() > 1) throw new IllegalArgumentException("REPORT_SORT_NOT_ALLOWED");
        // No sort given: the type chooses its own default (a null field), never a column that only the Document Register has.
        String sortField = sorting.isEmpty() ? null : sorting.getFirst().get("field");
        String sortDirection = sorting.isEmpty() ? "asc" : sorting.getFirst().get("direction");
        JsonNode templateSnapshot = templates.snapshot(actor, request.definitionCode(), new com.eqms.service.report.ReportTemplateService.Criteria(
                version == null ? null : Integer.valueOf(version.toString()), request.fields(), filters, sortField, sortDirection));
        String reportTitle=com.eqms.service.report.ReportTemplateService.validatedTitle(requestedTitle,templateSnapshot.path("definition").path("displayName").asText());
        ((com.fasterxml.jackson.databind.node.ObjectNode)templateSnapshot).put("reportTitle",reportTitle);
        Map<String, Object> definition = jdbc.queryForMap("select * from report_definitions where code=? and active=true", request.definitionCode());
        validateFormat(definition, request.format());
        validateFields(request.definitionCode(), request.fields());
        // REPORT-RUN-SIGNATURE-2026-11-12: a run of the Audit Trail report is signed by the person who requests it, with a reason.
        boolean signedRun = templates.runNeedsSignature(templateSnapshot.path("definition").path("sourceCode").asText());
        String runReason = request.reason() == null ? "" : request.reason().trim();
        if (signedRun) {
            if (runReason.isEmpty() || runReason.length() > 1000) throw new IllegalArgumentException("REPORT_RUN_REASON_REQUIRED");
            signatures.requireValidToken(actor, request.signatureToken());
        }
        // REPORT-FULL-RUN-2026-11-12: a run needs a filter unless the person chooses Full; the size is checked now, so a report that cannot be made is refused here and not as a failed run later.
        boolean full = Boolean.TRUE.equals(request.full());
        templates.requireNarrowing(templateSnapshot.path("definition").path("sourceCode").asText(), filters, full);
        ((com.fasterxml.jackson.databind.node.ObjectNode)templateSnapshot).put("full", full);
        long totalRows = templates.render(actor, request.definitionCode(), templateSnapshot, 1, 1, false).total();
        if (totalRows > (full ? templates.maxRowsFull() : templates.maxRows())) throw new IllegalArgumentException("REPORT_ROW_LIMIT_EXCEEDED");
        if (totalRows > templates.maxRows() && !Set.of("CSV", "XLSX", "PDF").contains(request.format().toUpperCase(Locale.ROOT))) throw new IllegalArgumentException("REPORT_FORMAT_ROW_LIMIT_EXCEEDED");
        UUID id = UUID.randomUUID();
        JsonNode parameters = safeJson(request.parameters());
        JsonNode fields = templateSnapshot.path("fields");
        JsonNode sort = safeJson(sorting);
        JsonNode authSnapshot = templateSnapshot;
        String normalizedKey = normalizeKey(idempotencyKey);
        int inserted = jdbc.update("""
                insert into report_runs(id,definition_code,definition_version,requester_user_id,request_type,requested_format,parameters,selected_fields,sort_spec,authorization_snapshot,status,idempotency_key,full_run)
                values(?,?,?,?,?,?,cast(? as jsonb),cast(? as jsonb),cast(? as jsonb),cast(? as jsonb),'QUEUED',?,?)
                on conflict(requester_user_id,idempotency_key) do nothing
                """, id, request.definitionCode(), templateSnapshot.path("definition").path("definitionVersion").asInt(), actor.getId(), "ON_DEMAND",
                request.format().toUpperCase(Locale.ROOT), parameters.toString(), fields.toString(), sort.toString(), authSnapshot.toString(), normalizedKey, full);
        UUID resolved = jdbc.query("select id from report_runs where requester_user_id=? and idempotency_key=?", rs -> rs.next() ? UUID.fromString(rs.getString(1)) : id,
                actor.getId(), normalizedKey);
        if (inserted == 0) {
            Map<String,Object> existing = jdbc.queryForMap("select definition_code,requested_format,parameters,selected_fields,sort_spec,full_run from report_runs where id=?", resolved);
            try {
                if (!request.definitionCode().equals(existing.get("definition_code")) || !request.format().toUpperCase(Locale.ROOT).equals(existing.get("requested_format"))
                    || !parameters.equals(objectMapper.readTree(String.valueOf(existing.get("parameters"))))
                    || !fields.equals(objectMapper.readTree(String.valueOf(existing.get("selected_fields"))))
                    || !sort.equals(objectMapper.readTree(String.valueOf(existing.get("sort_spec"))))
                    || full != Boolean.TRUE.equals(existing.get("full_run")))
                    throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "REPORT_IDEMPOTENCY_CONFLICT");
            } catch (java.io.IOException invalid) { throw new IllegalStateException("REPORT_SNAPSHOT_INVALID"); }
            return resolved;
        }
        jdbc.update("update report_runs set report_title=? where id=?",reportTitle,resolved);
        com.eqms.entity.ElectronicSignature runSignature = signedRun
                ? signatures.record(actor, request.signatureToken(), MEANING_RUN_REQUEST, "REPORT_RUN", resolved, reportTitle, runReason, null, "QUEUED") : null;
        com.eqms.service.EntityChangeBroadcaster.changed("REPORT_RUN", resolved, null);
        jdbc.update("insert into report_run_events(run_id,event_type,detail) values(?, 'QUEUED', cast(? as jsonb))", resolved,
                objectMapper.valueToTree(runSignature == null ? Map.of("definition", request.definitionCode(), "format", request.format(), "full", full)
                        : Map.of("definition", request.definitionCode(), "format", request.format(), "full", full, "signatureRef", runSignature.getSignatureId())).toString());
        auditTrail.logAs(actor, "REPORT_RUN", runCode(resolved, request.definitionCode()), resolved, "REPORT_RUN_QUEUED", null, "QUEUED", "Report run requested; definition version " + definition.get("definition_version")
                + (runSignature == null ? "" : "; signed (" + runReason + ") [signature " + runSignature.getSignatureId() + "]")
                + (full ? "; Full run (no filter required), " + totalRows + " rows" : "; " + totalRows + " rows")
                + sensitiveNote(templates.sensitiveColumns(templateSnapshot.path("definition").path("sourceCode").asText(), fields)),
                java.util.List.of(com.eqms.util.AuditChanges.of("Report",null,request.definitionCode()), com.eqms.util.AuditChanges.of("Definition Version",null,definition.get("definition_version")), com.eqms.util.AuditChanges.of("Rows",null,totalRows), com.eqms.util.AuditChanges.of("Full Run",null,full ? "Yes" : "No")));
        return resolved;
    }

    public Map<String, Object> runs(UserAccount actor, String search, int page, int limit, String sortBy, String sortDirection) {
        return runs(actor, search, null, null, null, null, null, null, null, page, limit, sortBy, sortDirection);
    }

    /** Run history with the list filters of REPORT-LIST-STANDARD-2026-10-14: status, template, output format, and the queued and completed date ranges (yyyy-MM-dd, inclusive). */
    public Map<String, Object> runs(UserAccount actor, String search, String status, String definitionCode, String queuedFrom, String queuedTo,
                                    String format, String completedFrom, String completedTo,
                                    int page, int limit, String sortBy, String sortDirection) {
        require(actor, "reports.run.view_own", "report.module.view");
        boolean all = permissions.hasPermission(actor, "reports.run.view_all");
        int safeLimit = Math.min(Math.max(limit, 1), 100); int safePage = Math.max(page, 1); int offset = (safePage - 1) * safeLimit;
        String where = all ? "" : "and r.requester_user_id=?";
        List<Object> filterArgs = new ArrayList<>();
        if (status != null && !status.isBlank()) { where += " and r.status = ?"; filterArgs.add(status.trim()); }
        if (definitionCode != null && !definitionCode.isBlank()) { where += " and r.definition_code = ?"; filterArgs.add(definitionCode.trim()); }
        if (queuedFrom != null && !queuedFrom.isBlank()) { where += " and r.queued_at >= cast(? as date)"; filterArgs.add(queuedFrom.trim()); }
        if (queuedTo != null && !queuedTo.isBlank()) { where += " and r.queued_at < cast(? as date) + interval '1 day'"; filterArgs.add(queuedTo.trim()); }
        // The output format the person asked for (always stored with the run) and the completed date range (yyyy-MM-dd, inclusive).
        if (format != null && !format.isBlank()) { where += " and r.requested_format = ?"; filterArgs.add(format.trim().toUpperCase(Locale.ROOT)); }
        if (completedFrom != null && !completedFrom.isBlank()) { where += " and r.completed_at >= cast(? as date)"; filterArgs.add(completedFrom.trim()); }
        if (completedTo != null && !completedTo.isBlank()) { where += " and r.completed_at < cast(? as date) + interval '1 day'"; filterArgs.add(completedTo.trim()); }
        String term = "%" + (search == null ? "" : search.trim()) + "%";
        String orderColumn = switch (sortBy == null ? "queuedAt" : sortBy) {
            case "definitionCode" -> "r.definition_code";
            case "status" -> "r.status";
            case "completedAt" -> "r.completed_at";
            default -> "r.queued_at";
        };
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        List<Object> dataArgs = new ArrayList<>(List.of(term, term, term));
        if (!all) dataArgs.add(actor.getId());
        dataArgs.addAll(filterArgs);
        dataArgs.add(safeLimit); dataArgs.add(offset);
        List<Map<String, Object>> data = jdbc.queryForList("select r.report_title as \"reportTitle\", r.full_run as \"fullRun\", r.id, r.definition_code as \"definitionCode\", r.definition_version as \"definitionVersion\", (select rv.revision from report_template_revisions rv where rv.definition_code=r.definition_code and rv.definition_version=r.definition_version) as \"revision\", r.status, r.progress, r.reason_code as \"reasonCode\", r.error_message as \"errorMessage\", r.queued_at as \"queuedAt\", r.completed_at as \"completedAt\", r.requested_format as \"requestedFormat\", a.id as \"artifactId\", a.format as \"artifactFormat\", a.generated_filename as \"artifactFilename\", a.byte_size as \"artifactSize\" from report_runs r left join report_artifacts a on a.run_id=r.id where (eqms_fold(r.definition_code) like eqms_fold(?) or eqms_fold(cast(r.id as text)) like eqms_fold(?) or eqms_fold(r.report_title) like eqms_fold(?)) " + where + " order by " + orderColumn + " " + direction + " nulls last, r.id desc limit ? offset ?", dataArgs.toArray());
        List<Object> countArgs = new ArrayList<>(List.of(term, term, term)); if (!all) countArgs.add(actor.getId());
        countArgs.addAll(filterArgs);
        Long total = jdbc.queryForObject("select count(*) from report_runs r where (eqms_fold(r.definition_code) like eqms_fold(?) or eqms_fold(cast(r.id as text)) like eqms_fold(?) or eqms_fold(r.report_title) like eqms_fold(?)) " + where, Long.class, countArgs.toArray());
        long resolvedTotal = total == null ? 0 : total;
        return Map.of("data", data, "pagination", Map.of("page", safePage, "limit", safeLimit, "total", resolvedTotal, "totalPages", (int) Math.ceil((double) resolvedTotal / safeLimit)));
    }

    /** Metadata-only run detail. Artifact bytes remain available only through the re-authorized download endpoint. */
    public Map<String,Object> runDetail(UserAccount actor, UUID runId) {
        templates.require(actor, "reports.run.view_own", "report.module.view");
        require(actor, "reports.run.view_own", "report.module.view");
        Map<String,Object> run = new LinkedHashMap<>(jdbc.queryForMap("select id, run_number as \"runNumber\", report_title as \"reportTitle\", full_run as \"fullRun\", definition_code as \"definitionCode\", definition_version as \"definitionVersion\", (select rv.revision from report_template_revisions rv where rv.definition_code=report_runs.definition_code and rv.definition_version=report_runs.definition_version) as \"revision\", requester_user_id as \"requesterUserId\", (select u.full_name from app_users u where u.id = requester_user_id) as \"requesterName\", request_type as \"requestType\", schedule_id as \"scheduleId\", (select s.name from report_schedules s where s.id = schedule_id) as \"scheduleName\", requested_format as \"requestedFormat\", parameters, selected_fields as \"selectedFields\", sort_spec as \"sortSpec\", authorization_snapshot as \"authorizationSnapshot\", status, progress, attempt_count as \"attemptCount\", reason_code as \"reasonCode\", error_message as \"errorMessage\", queued_at as \"queuedAt\", started_at as \"startedAt\", as_of_at as \"asOfAt\", completed_at as \"completedAt\" from report_runs where id=?", runId));
        boolean all = permissions.hasPermission(actor, "reports.run.view_all");
        if (!all && !actor.getId().toString().equals(String.valueOf(run.get("requesterUserId")))) throw new SecurityException("REPORT_SCOPE_DENIED");
        // Internal snapshots contain source identities, aggregate data and embedded assets.
        // They are not part of the history metadata API. Bytes use the reauthorized endpoint.
        // Only the approval facts of the template as it was when the run was made are shown; the role scopes stay internal.
        JsonNode snapshot = readSnapshot(run.remove("authorizationSnapshot"));
        // jsonb columns come out of the driver as database objects; the API returns them as JSON (arrays stay arrays).
        run.put("parameters", readSnapshot(run.get("parameters")));
        // The number a person quotes for this run, and its filters as a person reads them (name and label of each value, never an identifier).
        run.put("runLabel", runLabel(run.get("runNumber")));
        String filterText;
        try { filterText = templates.filterSummary(actor, String.valueOf(run.get("definitionCode")), snapshot); }
        catch (RuntimeException unreadable) { filterText = ""; }
        run.put("filterSummary", filterText);
        run.put("selectedFields", readJsonArray(run.get("selectedFields")));
        run.put("sortSpec", readJsonArray(run.get("sortSpec")));
        Map<String,String> fieldNames;
        try { fieldNames = templates.fieldNames(snapshot); }
        catch (RuntimeException unknownType) { fieldNames = Map.of(); }
        run.put("fieldNames", fieldNames);
        JsonNode definition = snapshot.path("definition");
        Map<String,Object> templateAtRun = new LinkedHashMap<>();
        templateAtRun.put("displayName", definition.hasNonNull("displayName") ? definition.get("displayName").asText() : null);
        templateAtRun.put("revision", definition.hasNonNull("revision") ? definition.get("revision").asInt() : run.get("revision"));
        templateAtRun.put("gmpUse", definition.path("gmpUse").asBoolean(false));
        templateAtRun.put("approvalStatus", definition.hasNonNull("approvalStatus") ? definition.get("approvalStatus").asText() : null);
        templateAtRun.put("approvedVersion", definition.hasNonNull("approvedVersion") ? definition.get("approvedVersion").asInt() : null);
        templateAtRun.put("approvedAt", definition.hasNonNull("approvedAt") ? definition.get("approvedAt").asText() : null);
        templateAtRun.put("nameFormatId", definition.hasNonNull("nameFormatId") ? definition.get("nameFormatId").asText() : null);
        run.put("templateAtRun", templateAtRun);
        // A run of a type that is signed (the Audit Trail report): who signed it, when, and the reason they gave. Never the signature identifiers.
        var signatures = jdbc.queryForList("select full_name as \"signedBy\", signed_at as \"signedAt\", reason from electronic_signatures where meaning=? and entity_type='REPORT_RUN' and entity_id=? order by signed_at desc limit 1", MEANING_RUN_REQUEST, runId);
        run.put("signature", signatures.isEmpty() ? null : signatures.getFirst());
        run.put("artifacts", jdbc.queryForList("select id, format, generated_filename as \"generatedFilename\", mime_type as \"mimeType\", byte_size as \"byteSize\", sha256, expires_at as \"expiresAt\", legal_hold as \"legalHold\", purged_at as \"purgedAt\", created_at as \"createdAt\" from report_artifacts where run_id=? order by created_at", runId));
        List<Map<String,Object>> events = jdbc.queryForList("select event_type as \"eventType\", reason_code as \"reasonCode\", detail::text as \"detail\", created_at as \"createdAt\" from report_run_events where run_id=? order by created_at", runId);
        for (Map<String,Object> event : events) event.put("detail", displayDetail(readSnapshot(event.get("detail"))));
        run.put("events", events);
        // Who was told about this run is shown to people who manage schedules (names of recipients are personal data).
        run.put("deliveries", permissions.hasPermission(actor, "reports.schedule.manage") ? jdbc.queryForList("select a.channel, a.event_code as \"eventCode\", a.status, a.reason_code as \"reasonCode\", a.created_at as \"createdAt\", u.full_name as \"recipientName\" from report_delivery_attempts a left join app_users u on u.id = a.recipient_user_id where a.run_id=? order by a.created_at", runId) : null);
        return run;
    }

    /** Limited, non-official preview. It does not create an artifact or enter report history. */
    public Map<String,Object> preview(UserAccount actor, String definitionCode, List<String> fields) {
        return templates.preview(actor, definitionCode, new com.eqms.service.report.ReportTemplateService.Criteria(null, fields, Map.of(), "documentNumber", "asc"), 1);
    }

    public DownloadArtifact download(UserAccount actor, UUID runId, UUID artifactId) {
        Map<String,Object> artifact=authorizedDownloadArtifact(actor,runId,artifactId);
        try {
            byte[] bytes = fileStorage.readReportArtifact(String.valueOf(artifact.get("provider")), String.valueOf(artifact.get("object_key")));
            if (!HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)).equalsIgnoreCase(String.valueOf(artifact.get("sha256")))) throw new IllegalStateException("REPORT_ARTIFACT_CHECKSUM_MISMATCH");
            auditTrail.logAs(actor, "REPORT_ARTIFACT", String.valueOf(artifact.get("generated_filename")), artifactId, "REPORT_ARTIFACT_DOWNLOADED", null, null, "Artifact download authorized and checksum verified");
            return new DownloadArtifact(String.valueOf(artifact.get("generated_filename")), String.valueOf(artifact.get("mime_type")), bytes);
        }
        catch (Exception missing) { throw new IllegalStateException("REPORT_ARTIFACT_EXPIRED"); }
    }

    public record PreparedArtifact(String filename,String mimeType,VerifiedDownloadService.Prepared file) { }

    public PreparedArtifact prepareDownload(UserAccount actor,UUID runId,UUID artifactId) { return prepareArtifact(actor,runId,artifactId,"REPORT_ARTIFACT_DOWNLOADED","Artifact download authorized and checksum verified"); }

    /** A file to look at in the browser (a PDF, in the EmbedPDF viewer): the same authorisation and checksum check as a download, recorded as a preview. */
    public PreparedArtifact preparePreview(UserAccount actor,UUID runId,UUID artifactId) { return prepareArtifact(actor,runId,artifactId,"REPORT_ARTIFACT_PREVIEWED","Artifact preview authorized and checksum verified"); }

    private PreparedArtifact prepareArtifact(UserAccount actor,UUID runId,UUID artifactId,String event,String description) {
        Map<String,Object> artifact=authorizedDownloadArtifact(actor,runId,artifactId);
        VerifiedDownloadService.Prepared file=null;
        try {
            file=verifiedDownloads.prepare(String.valueOf(artifact.get("object_key")),String.valueOf(artifact.get("sha256")));
            auditTrail.logAs(actor,"REPORT_ARTIFACT",String.valueOf(artifact.get("generated_filename")),artifactId,
                    event,null,null,description);
            return new PreparedArtifact(String.valueOf(artifact.get("generated_filename")),String.valueOf(artifact.get("mime_type")),file);
        } catch(VerifiedDownloadService.Busy busy) {throw busy;}
        catch(Exception missing) {
            if(file!=null)try{file.close();}catch(java.io.IOException cleanup){missing.addSuppressed(cleanup);}
            throw new IllegalStateException("REPORT_ARTIFACT_EXPIRED");
        }
    }

    private com.eqms.service.OnlyOfficeDocumentEditService onlyOffice;
    @org.springframework.beans.factory.annotation.Autowired
    public void configureOnlyOffice(com.eqms.service.OnlyOfficeDocumentEditService onlyOffice) { this.onlyOffice = onlyOffice; }
    /** The formats the OnlyOffice viewer shows; a PDF is shown by the EmbedPDF viewer from the preview download. */
    public static final Set<String> VIEWER_FORMATS = Set.of("CSV","XLSX");

    /**
     * The read-only OnlyOffice view of a CSV or XLSX report file (REPORT-ARTIFACT-PREVIEW-2026-11-14). It takes the permission of a download, because it shows the same data;
     * editing, download and print are switched off in the viewer, and the preview is recorded in the Audit Trail.
     */
    public Map<String,Object> artifactViewConfig(UserAccount actor,UUID runId,UUID artifactId) {
        Map<String,Object> artifact=authorizedDownloadArtifact(actor,runId,artifactId);
        if(!VIEWER_FORMATS.contains(String.valueOf(artifact.get("format")))) throw new IllegalArgumentException("REPORT_ARTIFACT_PREVIEW_NOT_SUPPORTED");
        Map<String,Object> config=objectMapper.convertValue(onlyOffice.buildStoredFileViewConfig("report-artifact",artifactId,String.valueOf(artifact.get("sha256")),String.valueOf(artifact.get("generated_filename")),actor),Map.class);
        auditTrail.logAs(actor,"REPORT_ARTIFACT",String.valueOf(artifact.get("generated_filename")),artifactId,"REPORT_ARTIFACT_PREVIEWED",null,null,"Artifact preview authorized");
        return config;
    }

    /** The bytes the document server fetches for the viewer: authenticated by its signed token, not by a session; the checksum is checked and an expired or purged file is refused. */
    public byte[] artifactBytesForViewer(UUID artifactId) {
        Map<String,Object> artifact=jdbc.queryForMap("select object_key, sha256, format from report_artifacts where id=? and purged_at is null and (expires_at is null or expires_at > now())",artifactId);
        if(!VIEWER_FORMATS.contains(String.valueOf(artifact.get("format")))) throw new IllegalArgumentException("REPORT_ARTIFACT_PREVIEW_NOT_SUPPORTED");
        try(var file=verifiedDownloads.prepare(String.valueOf(artifact.get("object_key")),String.valueOf(artifact.get("sha256")));var out=new java.io.ByteArrayOutputStream()) {
            file.transferTo(out);
            return out.toByteArray();
        } catch(VerifiedDownloadService.Busy busy) { throw busy; }
        catch(Exception missing) { throw new IllegalStateException("REPORT_ARTIFACT_EXPIRED"); }
    }

    /** Whether the person may open this run, and so read its Audit Trail tab: the permission and the object scope that the run's own read applies (REPORT-RUN-AUDIT-2026-11-16). */
    public boolean canViewRunAudit(UserAccount actor, UUID runId) {
        try {
            templates.require(actor, "reports.run.view_own", "report.module.view");
            require(actor, "reports.run.view_own", "report.module.view");
        } catch (RuntimeException denied) { return false; }
        var rows = jdbc.queryForList("select requester_user_id from report_runs where id=?", runId);
        if (rows.isEmpty()) return false;
        return permissions.hasPermission(actor, "reports.run.view_all") || actor.getId().toString().equals(String.valueOf(rows.get(0).get("requester_user_id")));
    }

    /** The files of a run, including one that was removed after it expired: its entries stay part of the history of the run. */
    public List<UUID> artifactIdsOfRun(UUID runId) { return jdbc.queryForList("select id from report_artifacts where run_id=?", UUID.class, runId); }

    /** The result of comparing a file a person holds with the file EQMS stored for a run (REPORT-FILE-VERIFY-2026-11-16). */
    public record FileVerification(boolean match,String storedSha256,String uploadedSha256,long storedSize,long uploadedSize,String storedFilename,String uploadedFilename) { }

    /**
     * A CSV or XLSX file that was downloaded or e-mailed can be edited outside EQMS. This reads the file a person holds, never stores it, and says whether it is byte for byte the file EQMS stored.
     * It takes the permission of a download (the answer discloses nothing the person cannot download) and each check is recorded in the Audit Trail, a mismatch under its own event.
     */
    public FileVerification verifyArtifactFile(UserAccount actor,UUID runId,UUID artifactId,java.io.InputStream upload,String uploadedName) {
        Map<String,Object> artifact;
        long storedSize;
        try {
            artifact=authorizedDownloadArtifact(actor,runId,artifactId);
            storedSize=jdbc.queryForObject("select byte_size from report_artifacts where id=?",Long.class,artifactId);
        } catch(org.springframework.dao.EmptyResultDataAccessException gone) { throw new IllegalStateException("REPORT_ARTIFACT_EXPIRED"); }
        String uploadedSha; long uploadedSize=0;
        try {
            var digest=MessageDigest.getInstance("SHA-256");
            byte[] buffer=new byte[8192]; int read;
            while((read=upload.read(buffer))>0) { digest.update(buffer,0,read); uploadedSize+=read; }
            uploadedSha=HexFormat.of().formatHex(digest.digest());
        } catch(java.io.IOException|java.security.NoSuchAlgorithmException unreadable) { throw new IllegalArgumentException("REPORT_VERIFY_FILE_UNREADABLE"); }
        if(uploadedSize==0) throw new IllegalArgumentException("REPORT_VERIFY_FILE_EMPTY");
        String stored=String.valueOf(artifact.get("sha256"));
        boolean match=stored.equalsIgnoreCase(uploadedSha);
        String name=uploadedName==null?"":uploadedName.replaceAll("\\p{Cc}"," ");
        if(name.length()>200) name=name.substring(0,200);
        String filename=String.valueOf(artifact.get("generated_filename"));
        auditTrail.logAs(actor,"REPORT_ARTIFACT",filename,artifactId,match?"REPORT_ARTIFACT_VERIFIED":"REPORT_ARTIFACT_VERIFY_MISMATCH",null,null,
                (match?"The file held by the user is the stored file. ":"The file held by the user is NOT the stored file. ")+"Checked file: "+name+" ("+uploadedSize+" bytes, SHA-256 "+uploadedSha+"); stored SHA-256 "+stored+".",
                java.util.List.of(com.eqms.util.AuditChanges.of("Checked File",null,name), com.eqms.util.AuditChanges.of("Result",null,match ? "Matches the stored file" : "Does NOT match the stored file")));
        jdbc.update("insert into report_run_events(run_id,event_type,reason_code,detail) values(?,?,?,jsonb_build_object('artifactId',cast(? as text),'uploadedSha256',cast(? as text)))",
                runId,match?"FILE_VERIFIED":"FILE_VERIFY_MISMATCH",match?null:"REPORT_FILE_MODIFIED",artifactId.toString(),uploadedSha);
        com.eqms.service.EntityChangeBroadcaster.changed("REPORT_RUN",runId,null);
        return new FileVerification(match,stored,uploadedSha,storedSize,uploadedSize,filename,name);
    }

    private Map<String,Object> authorizedDownloadArtifact(UserAccount actor,UUID runId,UUID artifactId) {
        templates.require(actor,"reports.artifact.download","report.module.export");
        require(actor, "reports.artifact.download", "report.module.export");
        Map<String,Object> artifact=jdbc.queryForMap("""
                select a.generated_filename, a.format, a.mime_type, a.object_key, a.provider, a.sha256, r.requester_user_id, r.definition_code, r.authorization_snapshot
                from report_artifacts a join report_runs r on r.id=a.run_id
                where a.id=? and a.run_id=? and a.purged_at is null and (a.expires_at is null or a.expires_at > now())
                """,artifactId, runId);
        boolean canViewAll=permissions.hasPermission(actor,"reports.run.view_all");
        if (!canViewAll && !actor.getId().toString().equals(String.valueOf(artifact.get("requester_user_id")))) throw new SecurityException("REPORT_SCOPE_DENIED");
        reauthorizeArtifactScope(actor, String.valueOf(artifact.get("definition_code")), String.valueOf(artifact.get("authorization_snapshot")));
        return artifact;
    }

    @org.springframework.transaction.annotation.Transactional
    public void retryRun(UserAccount actor, UUID runId) {
        shadow.run(actor, "REPORT_RUN", runId, "RETRY", com.eqms.service.authorization.ShadowGuard::isDenial, () -> retryRunInner(actor, runId));
    }

    private void retryRunInner(UserAccount actor, UUID runId) {
        // who may retry (the create or the export permission, and every run or their own) is decided by the Hybrid engine (ShadowGuard, REPORT_RUN, relation MAY_RETRY)
        Map<String,Object> run = jdbc.queryForMap("select requester_user_id,status,definition_code,authorization_snapshot from report_runs where id=? for update", runId);
        if (!Set.of("FAILED", "RETRY_SCHEDULED").contains(String.valueOf(run.get("status")))) throw new IllegalStateException("REPORT_GENERATION_FAILED");
        // A run of a revision that is no longer effective is not generated again: the person starts a new request (REPORT-OBSOLETE-REVISION-2026-11-12).
        JsonNode queuedWith = readSnapshot(run.get("authorization_snapshot"));
        if ("METADATA_V1".equals(queuedWith.path("protocol").asText())) templates.requireRunRevisionEffective(String.valueOf(run.get("definition_code")), queuedWith);
        jdbc.update("update report_runs set status='QUEUED',reason_code=null,error_message=null,next_attempt_at=now(),lease_until=null where id=?", runId);
        jdbc.update("insert into report_run_events(run_id,event_type,detail) values(?,'RETRY_REQUESTED',cast(? as jsonb))",runId,objectMapper.valueToTree(Map.of("requestedBy",actor.getId().toString())).toString());
        com.eqms.service.EntityChangeBroadcaster.changed("REPORT_RUN", runId, null);
        auditTrail.logAs(actor, "REPORT_RUN", runCode(runId, runId.toString()), runId, "REPORT_RUN_RETRY_REQUESTED", String.valueOf(run.get("status")), "QUEUED", "Retry requested");
    }

    private void reauthorizeArtifactScope(UserAccount actor, String definitionCode, String rawSnapshot) {
        try {
            JsonNode snapshot = objectMapper.readTree(rawSnapshot);
            if ("METADATA_V1".equals(snapshot.path("protocol").asText())) {
                templates.reauthorize(actor, definitionCode, snapshot);
                return;
            }
            if (!"DOCUMENT_STATUS".equals(definitionCode)) throw new SecurityException("REPORT_SOURCE_NOT_SUPPORTED");
            JsonNode ids = snapshot.path("sourceDocumentIds");
            if (!ids.isArray()) throw new SecurityException("REPORT_AUTHORIZATION_CHANGED");
            for (JsonNode id : ids) {
                DocumentRecord document = documents.findById(UUID.fromString(id.asText())).orElseThrow(() -> new SecurityException("REPORT_AUTHORIZATION_CHANGED"));
                if (!documentAuthorization.canViewDocument(actor, document)) throw new SecurityException("REPORT_AUTHORIZATION_CHANGED");
            }
        } catch (SecurityException denied) { throw denied; }
        catch (Exception malformed) { throw new SecurityException("REPORT_AUTHORIZATION_CHANGED"); }
    }

    private JsonNode safeJson(Object value) { return value == null ? objectMapper.createObjectNode() : objectMapper.valueToTree(value); }
    private void requireVersionedTemplateEndpoint(String code) {
        Integer count=jdbc.queryForObject("select count(*) from report_definitions where code=? and source_code is not null",Integer.class,code);
        if (Integer.valueOf(1).equals(count)) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"REPORT_USE_VERSIONED_TEMPLATE_ENDPOINT");
    }
    /** REPORT-FILE-RETENTION-PERMANENT-2026-10-14: a report file never expires by age. Legal hold and purge logic stay in place. */
    private Instant resolveRetentionExpiry(String definitionCode) {
        return null;
    }
    private String normalizeKey(String key) { if (key!=null && key.length()>160) throw new IllegalArgumentException("REPORT_IDEMPOTENCY_KEY_INVALID"); return key==null||key.isBlank()?UUID.randomUUID().toString():key; }
    private void validateFormat(Map<String,Object> definition, String format) {
        String allowed=String.valueOf(definition.get("allowed_formats")); if (format == null || !allowed.contains("\"" + format.toUpperCase(Locale.ROOT) + "\"")) throw new IllegalArgumentException("REPORT_FORMAT_NOT_ALLOWED");
    }
    private void validateFields(String definitionCode, List<String> fields) {
        if (fields == null || fields.isEmpty()) return;
        Integer illegal=jdbc.queryForObject("select count(*) from unnest(?::text[]) x where not exists (select 1 from report_definition_fields f where f.definition_code=? and f.field_code=x and f.allowed=true)", Integer.class, fields.toArray(String[]::new), definitionCode);
        if (illegal != null && illegal > 0) throw new IllegalArgumentException("REPORT_FIELD_NOT_ALLOWED");
    }
    private boolean hasArtifactDownloadPermission(UserAccount user) { return permissions.hasPermission(user, "reports.artifact.download") || permissions.hasPermission(user, "report.module.export"); }
    private void require(UserAccount actor, String code) { if (!permissions.hasPermission(actor, code)) throw new SecurityException("REPORT_SCOPE_DENIED"); }
    private void require(UserAccount actor, String modern, String legacy) { if (!permissions.hasPermission(actor, modern) && !permissions.hasPermission(actor, legacy)) throw new SecurityException("REPORT_SCOPE_DENIED"); }

    /** Parses a stored JSON array. An empty array when there is nothing readable or the value is not an array. */
    private JsonNode readJsonArray(Object raw) {
        JsonNode node = raw == null ? null : readSnapshot(raw);
        return node != null && node.isArray() ? node : objectMapper.createArrayNode();
    }

    /** Parses a stored JSON value (snapshot or event detail). An empty object when there is nothing readable. */
    private JsonNode readSnapshot(Object raw) {
        if (raw == null) return objectMapper.createObjectNode();
        try {
            JsonNode node = objectMapper.readTree(String.valueOf(raw));
            return node == null || node.isNull() ? objectMapper.createObjectNode() : node;
        } catch (Exception unreadable) {
            return objectMapper.createObjectNode();
        }
    }

    /** What of the detail of an event of a run a person is told: the facts, by name. The identifiers the event keeps for the server (artifactId ...) are not returned. */
    private static final Set<String> EVENT_DETAIL_SHOWN = Set.of("full", "format", "definition", "sha256", "attempt", "delaySeconds", "reason", "rows");
    static JsonNode displayDetail(JsonNode detail) {
        var shown = new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode();
        detail.fields().forEachRemaining(entry -> { if (EVENT_DETAIL_SHOWN.contains(entry.getKey())) shown.set(entry.getKey(), entry.getValue()); });
        return shown;
    }

    /** The number of a run as a person reads and quotes it (RUN-000123); the identifier of the run is an internal key and is never printed in a file. */
    /** What the Audit Trail calls a run: its own number (RUN-000176), never the code of its template, which every run of that template shares. */
    private String runCode(UUID runId, String fallback) {
        String number = jdbc.query("select run_number from report_runs where id=?", rs -> rs.next() ? runLabel(rs.getObject(1)) : null, runId);
        return number == null || number.isEmpty() ? fallback : number;
    }

    public static String runLabel(Object runNumber) {
        return runNumber instanceof Number number ? String.format("RUN-%06d", number.longValue()) : "";
    }

    /** Called by the scheduled worker. Claiming is deliberately lease-based and does not execute in an HTTP thread. */
    public boolean processOneQueuedRun() {
        List<Map<String,Object>> candidates=jdbc.queryForList("""
                with candidate as (select id from report_runs where status in ('QUEUED','RETRY_SCHEDULED') and next_attempt_at <= now()
                  order by queued_at for update skip locked limit 1)
                update report_runs r set status='PROCESSING', started_at=now(), progress=10,
                  attempt_count=attempt_count+1, lease_until=now()+interval '10 minutes'
                from candidate where r.id=candidate.id
                returning r.id, r.run_number, r.definition_code, r.requester_user_id, r.requested_format, r.selected_fields, r.parameters, r.authorization_snapshot, r.attempt_count
                """);
        if (candidates.isEmpty()) return false;
        Map<String,Object> run=candidates.getFirst(); UUID runId=UUID.fromString(run.get("id").toString());
        com.eqms.service.EntityChangeBroadcaster.changed("REPORT_RUN", runId, null);
        // Keep the short DB claim separate from rendering and renew without holding a transaction.
        try (var runLease = Objects.requireNonNull(runLeases, "Report run lease service is required")
                .maintain(runId, ((Number)run.get("attempt_count")).intValue())) {
            UserAccount requester=users.findById(UUID.fromString(run.get("requester_user_id").toString())).orElseThrow();
            String format=run.get("requested_format").toString();
            List<String> selected=objectMapper.readValue(String.valueOf(run.get("selected_fields")), objectMapper.getTypeFactory().constructCollectionType(List.class, String.class));
            JsonNode snapshot = objectMapper.readTree(String.valueOf(run.get("authorization_snapshot")));
            RenderedReport report;
            if ("METADATA_V1".equals(snapshot.path("protocol").asText())) {
                templates.requireRunRevisionEffective(run.get("definition_code").toString(), snapshot);
                validateFormat(jdbc.queryForMap("select allowed_formats from report_definitions where code=?",run.get("definition_code")),format);
                var metadata = templates.render(requester, run.get("definition_code").toString(), snapshot, 1, templates.maxRows(), true);
                ((com.fasterxml.jackson.databind.node.ObjectNode)snapshot).put("asOfAt",metadata.asOfAt());
                report = new RenderedReport(metadata.rows(), metadata.sourceIds());
                // Above the ordinary limit a report exists as CSV, XLSX or several PDF parts in one ZIP (REPORT-PDF-PARTS-2026-12-07); any other file of that size cannot be made safely.
                if (metadata.rows().size() - 1 > templates.maxRows() && !Set.of("CSV", "XLSX", "PDF").contains(format)) throw new IllegalArgumentException("REPORT_FORMAT_ROW_LIMIT_EXCEEDED");
            } else {
                // Preserve authorization semantics of historic queued runs; new requests pin METADATA_V1.
                report = renderRows(run.get("definition_code").toString(), requester, selected, templates.maxRows());
            }
            byte[] bytes;
            // What the report is, its run and when it was made (DEC-UI-2026-12-07-12). The template number is written as it is (RPT.0008); the parts of a large PDF share the name.
            String fileName=com.eqms.service.export.ExportFileNames.of(run.get("definition_code").toString(),snapshot.path("reportTitle").asText(snapshot.path("definition").path("displayName").asText()),runLabel(run.get("run_number")));
            boolean inParts="PDF".equals(format)&&report.rows().size()-1>templates.maxRows();
            if(inParts&&!snapshot.path("definition").hasNonNull("layout")) throw new IllegalArgumentException("REPORT_FORMAT_ROW_LIMIT_EXCEEDED");
            if(snapshot.path("definition").hasNonNull("layout")&&!"CSV".equals(format)) {
                var layout=objectMapper.treeToValue(snapshot.path("definition").path("layout"),com.eqms.service.report.ReportLayout.class);
                Map<String,String> presentation=new HashMap<>(Map.of("report.title",snapshot.path("reportTitle").asText(snapshot.path("definition").path("displayName").asText()),
                        "report.code",run.get("definition_code").toString(),"template.version",snapshot.path("definition").hasNonNull("revision")?com.eqms.service.report.ReportTemplateRevisionService.effectiveLabel(snapshot.path("definition").path("revision").asInt()):snapshot.path("definition").path("definitionVersion").asText(),
                        "report.executor",Objects.toString(requester.getFullName(),Objects.toString(requester.getUsername(),requester.getId().toString())),"report.generatedAt",com.eqms.util.DateTimeFormatUtils.formatDateTime(Instant.now()),
                        "report.asOfAt",com.eqms.util.DateTimeFormatUtils.display(snapshot.path("asOfAt").asText()),
                        "template.name",snapshot.path("definition").path("displayName").asText(),"report.runId",runLabel(run.get("run_number")),"report.gmpNotice",""));
                // The statement of GMP status names the run and the moments of the data and of the generation (REPORT-GMP-NOTICE-2026-11-15).
                presentation.put("report.gmpNotice",gmpNoticeOf(snapshot.path("definition"),presentation.get("report.runId"),presentation.get("report.asOfAt"),presentation.get("report.generatedAt")));
                presentation.putAll(signatureValuesOf(runId));
                presentation.putAll(frameValuesOf(requester,snapshot,report.rows().size()-1));
                ((com.fasterxml.jackson.databind.node.ObjectNode)snapshot).set("presentation",objectMapper.valueToTree(presentation));
                var charts=com.eqms.service.report.ReportCharts.calculate(layout.effectiveCharts(),selected,report.rows());
                ((com.fasterxml.jackson.databind.node.ObjectNode)snapshot).set("charts",objectMapper.valueToTree(charts));
                if(inParts) {
                    bytes=com.eqms.service.report.ReportPdfParts.zip(report.rows(),templates.maxRows(),fileName,52_428_800,part->{
                        Map<String,String> values=new HashMap<>(presentation);
                        values.put("report.rowOffset",String.valueOf(part.rowOffset()));
                        values.put("report.gmpNotice",part.statement()+" "+presentation.get("report.gmpNotice"));
                        // The charts count the whole result, so they are shown once, in the first part.
                        var partCharts=part.number()==1?charts:charts.subList(0,0);
                        return words==null?com.eqms.service.report.ReportPresentationRenderer.render(format,part.rows(),layout,values,partCharts):words.render(format,part.rows(),layout,values,partCharts);
                    });
                } else bytes=words==null?com.eqms.service.report.ReportPresentationRenderer.render(format,report.rows(),layout,presentation,charts):words.render(format,report.rows(),layout,presentation,charts);
            } else bytes=render(format, report.rows());
            if (bytes.length > 52_428_800) throw new IllegalArgumentException("REPORT_ARTIFACT_LIMIT_EXCEEDED");
            // A newer revision may have become effective while this one was being rendered: nothing is stored then.
            if ("METADATA_V1".equals(snapshot.path("protocol").asText())) templates.requireRunRevisionEffective(run.get("definition_code").toString(), snapshot);
            runLease.requireOwned();
            String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
            UUID artifactId=UUID.randomUUID(); String code=run.get("definition_code").toString().toLowerCase(Locale.ROOT);
            String extension=inParts?"zip":format.toLowerCase(Locale.ROOT); String mime=inParts?"application/zip":mimeFor(format); String artifactKey=StoragePathBuilder.reportArtifact(code,java.time.Year.now().getValue(),java.time.LocalDate.now().getMonthValue(),runId,artifactId,extension);
            // Only the storage path is lower case (REPORT-FILE-NAME-2026-11-16).
            String fileBase=fileName+"."+extension;
            int attempt = ((Number)run.get("attempt_count")).intValue();
            jdbc.update("insert into report_artifact_publication_journal(artifact_id,run_id,attempt_number,object_key,sha256) values(?,?,?,?,?)",artifactId,runId,attempt,artifactKey,hash);
            FileStorageService.StorageWriteResult stored = fileStorage.storeReportArtifact(artifactKey, new java.io.ByteArrayInputStream(bytes), mime);
            if (!hash.equalsIgnoreCase(stored.checksum())) throw new IllegalStateException("REPORT_ARTIFACT_CHECKSUM_MISMATCH");
            if ("METADATA_V1".equals(snapshot.path("protocol").asText())) {
                ((com.fasterxml.jackson.databind.node.ObjectNode) snapshot).set("sourceDocumentIds", objectMapper.valueToTree(report.sourceDocumentIds()));
                templates.reauthorize(requester, run.get("definition_code").toString(), snapshot);
            }
            Instant expiresAt = resolveRetentionExpiry(String.valueOf(run.get("definition_code")));
            ((com.fasterxml.jackson.databind.node.ObjectNode)snapshot).set("sourceDocumentIds",objectMapper.valueToTree(report.sourceDocumentIds()));
            runLease.requireOwned();
            publisher.publish(runId,attempt,artifactId,run.get("definition_code").toString(),snapshot,format,fileBase,stored,mime,bytes.length,hash,expiresAt);
            // The report is complete: the working copies of it that were shown at the Output step are no longer needed (REPORT-OUTPUT-PREVIEW-2026-11-16).
            if (previewFiles != null) previewFiles.removeAfterRun(requester.getId(), run.get("definition_code").toString());
            if (delivery != null) delivery.notifyRecipientsOfCompletedRun(runId, fileBase, bytes);
        } catch (OutOfMemoryError tooBig) {
            // An Error is not an Exception: without this the run would stay PROCESSING until its lease expired and then be tried again, and again.
            publisher.fail(runId,((Number)run.get("attempt_count")).intValue(),new IllegalArgumentException("REPORT_TOO_LARGE"));
            if (delivery != null) delivery.notifyRequesterOfFailedRun(runId);
        } catch (Exception failure) {
            publisher.fail(runId,((Number)run.get("attempt_count")).intValue(),failure);
            if (delivery != null) delivery.notifyRequesterOfFailedRun(runId);
        }
        return true;
    }

    /**
     * REPORT-SIGNATURE-IN-FILE-2026-11-13: a run that was signed at the request (the audit-record reports) says so in its file: who signed, when, the reason and the number of the
     * signature, so a file held on its own can be traced to the signature. A run that was not signed adds nothing.
     */
    Map<String,String> signatureValuesOf(UUID runId) {
        var rows = jdbc.queryForList("select full_name, signed_at, reason, signature_id from electronic_signatures where meaning=? and entity_type='REPORT_RUN' and entity_id=? order by signed_at desc limit 1", MEANING_RUN_REQUEST, runId);
        if (rows.isEmpty()) return Map.of();
        var row = rows.getFirst();
        Map<String,String> values = new HashMap<>();
        values.put("report.signedBy", Objects.toString(row.get("full_name"), ""));
        values.put("report.signedAt", com.eqms.util.DateTimeFormatUtils.display(row.get("signed_at")));
        values.put("report.signatureReason", Objects.toString(row.get("reason"), ""));
        values.put("report.signatureId", Objects.toString(row.get("signature_id"), ""));
        return values;
    }

    /**
     * The values that the frame of a page can show about the run (REPORT-APPEARANCE-2026-11-14): the filters it was run with (the names of the fields as the template
     * has them), the number of rows, who approved the template and when, and the department and position of the person who ran it. A value that is not known is empty.
     */
    private Map<String,String> frameValuesOf(UserAccount requester,JsonNode snapshot,int rows) {
        var values=new HashMap<String,String>();
        values.put("report.filters",templates.filterSummary(requester,snapshot.path("definition").path("code").asText(),snapshot));
        values.put("report.rowCount",String.valueOf(Math.max(0,rows)));
        values.put("report.executorDepartment",Objects.toString(requester.getDepartment(),""));
        values.put("report.executorPosition",Objects.toString(requester.getPosition(),""));
        JsonNode definition=snapshot.path("definition");
        String approver="";
        if(definition.hasNonNull("approvedByUserId")) {
            try { approver=users.findById(UUID.fromString(definition.path("approvedByUserId").asText())).map(UserAccount::getFullName).orElse(""); }
            catch (IllegalArgumentException malformed) { approver=""; }
        }
        values.put("template.approvedBy",Objects.toString(approver,""));
        values.put("template.approvedAt",definition.hasNonNull("approvedAt")?com.eqms.util.DateTimeFormatUtils.displayText(definition.path("approvedAt").asText()):"");
        return values;
    }

    /** The statement of GMP status the file carries (REPORT-GMP-NOTICE-2026-11-12); the approver is named by the user table, never by an identifier. */
    private String gmpNoticeOf(JsonNode definition, String runId, String asOfAt, String generatedAt) {
        String approver = null;
        if (definition.hasNonNull("approvedByUserId")) {
            try { approver = users.findById(UUID.fromString(definition.path("approvedByUserId").asText())).map(UserAccount::getFullName).orElse(null); }
            catch (IllegalArgumentException malformed) { approver = null; }
        }
        return com.eqms.service.report.ReportTemplateService.gmpNotice(definition, approver, runId, asOfAt, generatedAt);
    }

    /** Recovers a run whose worker died or lost its lease without issuing a duplicate artifact. */
    public int recoverExpiredLeases() {
        return jdbc.update("update report_runs set status=case when attempt_count>=3 then 'FAILED' else 'RETRY_SCHEDULED' end, reason_code='REPORT_GENERATION_FAILED', error_message='Worker lease expired', next_attempt_at=now(), lease_until=null where status='PROCESSING' and lease_until is not null and lease_until<now()");
    }

    /** Purge only expired, non-held artifacts; the database row remains as immutable evidence. */
    public int purgeExpiredArtifacts() {
        List<Map<String,Object>> candidates = jdbc.queryForList("""
                with candidate as (
                    select id from report_artifacts
                    where expires_at <= now() and purged_at is null and legal_hold=false
                      and (purge_claimed_at is null or purge_claimed_at < now() - interval '10 minutes')
                    order by expires_at for update skip locked limit 20
                )
                update report_artifacts a set purge_claimed_at=now() from candidate
                where a.id=candidate.id returning a.id, a.run_id, a.object_key
                """);
        int purged = 0;
        for (Map<String,Object> artifact : candidates) {
            UUID artifactId = UUID.fromString(artifact.get("id").toString());
            UUID runId = UUID.fromString(artifact.get("run_id").toString());
            try {
                fileStorage.deleteReportArtifact(String.valueOf(artifact.get("object_key")));
                jdbc.update("update report_artifacts set purged_at=now(), purge_claimed_at=null where id=? and legal_hold=false", artifactId);
                jdbc.update("insert into report_run_events(run_id,event_type,reason_code,detail) values(?,'ARTIFACT_PURGED','REPORT_ARTIFACT_EXPIRED',cast(? as jsonb))", runId, objectMapper.valueToTree(Map.of("artifactId", artifactId.toString())).toString());
                purged++;
            } catch (Exception ignored) {
                jdbc.update("update report_artifacts set purge_claimed_at=null where id=? and purged_at is null", artifactId);
            }
        }
        return purged;
    }

    /**
     * REPORT-LEGAL-HOLD-2026-10-14. Applying a hold needs a reason. Releasing it needs a reason, an electronic signature,
     * and a person other than the one who applied it: a release lets the file be removed, and that cannot be undone.
     */
    public void setArtifactLegalHold(UserAccount actor, UUID runId, UUID artifactId, boolean legalHold, String reason, String signatureToken) {
        shadow.run(actor, "REPORT_ARTIFACT", artifactId, (legalHold ? "PLACE_HOLD" : "RELEASE_HOLD"), com.eqms.service.authorization.ShadowGuard::isDenial, () -> setArtifactLegalHoldInner(actor, runId, artifactId, legalHold, reason, signatureToken));
    }

    private void setArtifactLegalHoldInner(UserAccount actor, UUID runId, UUID artifactId, boolean legalHold, String reason, String signatureToken) {
        // who may change a legal hold is decided by the Hybrid engine (ShadowGuard, REPORT_ARTIFACT, relation HOLD_RIGHT)
        if (reason == null || reason.isBlank()) throw new IllegalArgumentException("A reason is required to change a legal hold");
        Map<String, Object> current;
        try {
            current = jdbc.queryForMap("select legal_hold, generated_filename from report_artifacts where id=? and run_id=? and purged_at is null", artifactId, runId);
        } catch (org.springframework.dao.EmptyResultDataAccessException missing) {
            throw new IllegalArgumentException("REPORT_ARTIFACT_EXPIRED");
        }
        if (Boolean.TRUE.equals(current.get("legal_hold")) == legalHold)
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "REPORT_LEGAL_HOLD_UNCHANGED");
        com.eqms.entity.ElectronicSignature signature = null;
        if (!legalHold) {
            List<String> appliers = jdbc.queryForList("select detail->>'actorId' from report_run_events where run_id=? and event_type='LEGAL_HOLD_APPLIED' and detail->>'artifactId'=? order by created_at desc, id desc limit 1", String.class, runId, artifactId.toString());
            if (appliers.isEmpty() || appliers.getFirst() == null)
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "REPORT_LEGAL_HOLD_APPLIER_UNKNOWN");
            if (appliers.getFirst().equals(actor.getId().toString()))
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "REPORT_LEGAL_HOLD_SAME_PERSON");
            signatures.requireValidToken(actor, signatureToken);
            signature = signatures.record(actor, signatureToken, MEANING_LEGAL_HOLD_RELEASE, "REPORT_ARTIFACT", artifactId,
                    String.valueOf(current.get("generated_filename")), reason.trim(), "HELD", "RELEASED");
        }
        int updated = jdbc.update("update report_artifacts set legal_hold=? where id=? and run_id=? and purged_at is null", legalHold, artifactId, runId);
        if (updated != 1) throw new IllegalArgumentException("REPORT_ARTIFACT_EXPIRED");
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("artifactId", artifactId.toString());
        event.put("actorId", actor.getId().toString());
        event.put("reason", reason.trim());
        if (signature != null) event.put("signatureRef", signature.getSignatureId());
        jdbc.update("insert into report_run_events(run_id,event_type,detail) values(?, ?, cast(? as jsonb))", runId, legalHold ? "LEGAL_HOLD_APPLIED" : "LEGAL_HOLD_RELEASED", objectMapper.valueToTree(event).toString());
        String auditReason = reason.trim() + (signature == null ? "" : " [signature " + signature.getSignatureId() + "]");
        auditTrail.logAs(actor, "REPORT_ARTIFACT", String.valueOf(current.get("generated_filename")), artifactId, legalHold ? "REPORT_LEGAL_HOLD_APPLIED" : "REPORT_LEGAL_HOLD_RELEASED", null, null, auditReason,
                com.eqms.util.AuditChanges.with("Reason", auditReason, com.eqms.util.AuditChanges.of("Legal Hold",legalHold ? "No" : "Yes",legalHold ? "Yes" : "No")));
    }

    /** Runs schedules using the creator's current authorization; changed or revoked authorization suspends the schedule. */
    public boolean processOneDueSchedule() {
        List<Map<String,Object>> due = jdbc.queryForList("with candidate as (select id from report_schedules where active=true and status='ACTIVE' and next_run_at<=now() order by next_run_at for update skip locked limit 1) update report_schedules s set next_run_at=now()+interval '10 minutes',updated_at=now() from candidate where s.id=candidate.id returning s.*");
        if (due.isEmpty()) return false;
        Map<String,Object> schedule = due.getFirst(); UUID scheduleId = UUID.fromString(schedule.get("id").toString());
        try {
            UserAccount creator = users.findById(UUID.fromString(schedule.get("creator_user_id").toString())).orElseThrow();
            if (creator.getStatus() != UserStatus.Active || (!permissions.hasPermission(creator,"reports.run.create") && !permissions.hasPermission(creator,"report.module.export"))) { suspendSchedule(scheduleId, "SUSPENDED_AUTHORIZATION_CHANGED"); return true; }
            Map<String,Object> definition = jdbc.queryForMap("select * from report_definitions where code=?", schedule.get("definition_code"));
            // A template that was disabled or deleted stops its schedules; they are suspended and the people responsible are told, not retried in silence.
            if (!Boolean.TRUE.equals(definition.get("active")) || definition.get("deleted_at") != null) { suspendSchedule(scheduleId, "SUSPENDED_TEMPLATE_DISABLED"); return true; }
            // REPORT-RUN-SIGNATURE-2026-11-12: nobody is there to sign a scheduled run, so a schedule of a type whose runs are signed never produces a file.
            if (templates.runNeedsSignature(String.valueOf(definition.get("source_code")))) { suspendSchedule(scheduleId, "SUSPENDED_SIGNATURE_REQUIRED"); return true; }
            String format = String.valueOf(schedule.get("requested_format")); validateFormat(definition, format);
            List<String> fields = objectMapper.readValue(String.valueOf(schedule.get("selected_fields")), objectMapper.getTypeFactory().constructCollectionType(List.class, String.class)); validateFields(String.valueOf(schedule.get("definition_code")), fields);
            Instant next = nextOccurrence(parseCron(String.valueOf(schedule.get("cron_expression")))); if (next == null) { suspendSchedule(scheduleId, "SUSPENDED_INVALID_SCHEDULE"); return true; }
            Map<String,Object> criteria = objectMapper.readValue(String.valueOf(schedule.get("parameters")), objectMapper.getTypeFactory().constructMapType(Map.class,String.class,Object.class));
            criteria.remove("definitionVersion");
            Object requestedTitle=criteria.remove("reportTitle");
            UUID runId = UUID.randomUUID(); JsonNode snapshot = templates.snapshot(creator, String.valueOf(schedule.get("definition_code")),
                    new com.eqms.service.report.ReportTemplateService.Criteria(null, fields, criteria, null, "asc"));
            String reportTitle=com.eqms.service.report.ReportTemplateService.validatedTitle(requestedTitle,String.valueOf(definition.get("display_name")));
            ((com.fasterxml.jackson.databind.node.ObjectNode)snapshot).put("reportTitle",reportTitle);
            jdbc.update("insert into report_runs(id,definition_code,definition_version,requester_user_id,request_type,requested_format,parameters,selected_fields,authorization_snapshot,status,idempotency_key) values(?,?,?,?,?,?,cast(? as jsonb),cast(? as jsonb),cast(? as jsonb),'QUEUED',?)", runId, schedule.get("definition_code"), definition.get("definition_version"), creator.getId(), "SCHEDULED", format, String.valueOf(schedule.get("parameters")), snapshot.path("fields").toString(), snapshot.toString(), "schedule:"+scheduleId+":"+Instant.now().toEpochMilli());
            com.eqms.service.EntityChangeBroadcaster.changed("REPORT_RUN", runId, null);
            jdbc.update("insert into report_run_events(run_id,event_type,detail) values(?,'SCHEDULED',cast(? as jsonb))", runId, objectMapper.valueToTree(Map.of("scheduleId",scheduleId.toString())).toString());
            jdbc.update("update report_runs set report_title=?,schedule_id=? where id=?",reportTitle,scheduleId,runId);
            // REPORT-FIELD-CATALOG-2026-11-15: a scheduled run that exports columns describing a person is written to the Audit Trail with those columns, as an on-demand run is.
            List<String> sensitive = templates.sensitiveColumns(String.valueOf(definition.get("source_code")), snapshot.path("fields"));
            if (!sensitive.isEmpty()) auditTrail.logAs(creator, "REPORT_RUN", runCode(runId, String.valueOf(schedule.get("definition_code"))), runId, "REPORT_RUN_QUEUED", null, "QUEUED",
                    "Scheduled report run" + sensitiveNote(sensitive));
            jdbc.update("update report_schedules set last_run_at=now(),next_run_at=?,updated_at=now() where id=?", java.sql.Timestamp.from(next), scheduleId);
        } catch (SecurityException | IllegalArgumentException configurationFailure) {
            // REPORT-TEMPLATE-APPROVAL-2026-10-14: a template that is not approved for its current version is a reason of its own.
            suspendSchedule(scheduleId, "REPORT_NOT_APPROVED".equals(configurationFailure.getMessage()) ? "SUSPENDED_TEMPLATE_NOT_APPROVED" : Set.of("REPORT_TEMPLATE_DISABLED", "REPORT_TEMPLATE_DELETED", "REPORT_TYPE_DISABLED").contains(configurationFailure.getMessage()) ? "SUSPENDED_TEMPLATE_DISABLED" : "SUSPENDED_AUTHORIZATION_CHANGED");
        } catch (Exception transientFailure) {
            // Infrastructure failures must not be misrepresented as an authorization revocation.
            // Keep the schedule active and retry on the next bounded worker interval.
            jdbc.update("update report_schedules set next_run_at=now()+(?*interval '1 minute'),updated_at=now() where id=?", templates.scheduleRetryMinutes(), scheduleId);
        }
        return true;
    }
    private void suspendSchedule(UUID id, String reason) {
        jdbc.update("update report_schedules set active=false,status=?,updated_at=now() where id=?", reason, id);
        if (delivery != null) delivery.notifyScheduleSuspended(id, reason);
    }

    /** Hands a schedule to a named owner. Only the creator or a schedule administrator may do it; the reason and both owners are audited. */
    public void changeScheduleOwner(UserAccount actor, UUID id, UUID ownerUserId, String reason) {
        shadow.run(actor, "REPORT_SCHEDULE", id, "CHANGE_OWNER", com.eqms.service.authorization.ShadowGuard::isDenial, () -> changeScheduleOwnerInner(actor, id, ownerUserId, reason));
    }

    private void changeScheduleOwnerInner(UserAccount actor, UUID id, UUID ownerUserId, String reason) {
        requireScheduleExists(id);
        if (ownerUserId == null || reason == null || reason.isBlank() || reason.length() > 1000) throw new IllegalArgumentException("REPORT_SCHEDULE_INVALID");
        UserAccount owner = users.findById(ownerUserId).orElseThrow(() -> new IllegalArgumentException("REPORT_SCHEDULE_OWNER_INVALID"));
        if (owner.getStatus() != UserStatus.Active) throw new IllegalArgumentException("REPORT_SCHEDULE_OWNER_INVALID");
        Map<String,Object> row = jdbc.queryForMap("select coalesce(schedule_number, name) as name, owner_user_id from report_schedules where id=? for update", id);
        String previousOwner = String.valueOf(row.get("owner_user_id"));
        if (previousOwner.equals(ownerUserId.toString())) throw new IllegalArgumentException("REPORT_SCHEDULE_OWNER_UNCHANGED");
        String previousOwnerName = row.get("owner_user_id") == null ? null
                : users.findById(UUID.fromString(previousOwner)).map(UserAccount::getFullName).orElse(null);
        jdbc.update("update report_schedules set owner_user_id=?,updated_at=now() where id=?", ownerUserId, id);
        auditTrail.logAs(actor, "REPORT_SCHEDULE", String.valueOf(row.get("name")), id, "REPORT_SCHEDULE_OWNER_CHANGED", null, null, reason.trim(),
                com.eqms.util.AuditChanges.with("Reason", reason, com.eqms.util.AuditChanges.of("Owner", previousOwnerName, owner.getFullName())));
    }
    private RenderedReport renderRows(String definition, UserAccount requester, List<String> requestedFields, int maxRows) {
        if (!"DOCUMENT_STATUS".equals(definition)) throw new IllegalArgumentException("No renderer registered for " + definition);
        List<String> fields=requestedFields==null || requestedFields.isEmpty()?List.of("documentNumber","documentName","status","department","businessUnit"):requestedFields;
        Map<String,String> labels=Map.of("documentNumber","Document Number","documentName","Document Title","status","Status","department","Department","businessUnit","Business Unit","effectiveDate","Effective Date");
        List<List<String>> rows=new ArrayList<>(); List<String> sourceIds = new ArrayList<>(); rows.add(fields.stream().map(labels::get).toList());
        int limit = Math.max(1, maxRows);
        // Was documents.findAll().stream()... -- materialized the ENTIRE documents table into
        // memory on every report render regardless of maxRows. Permission filtering happens in
        // Java (documentAuthorization.canViewDocument), not SQL, so this can't become a single
        // WHERE-clause query without changing what "viewable" means here -- instead, page through
        // the table in bounded chunks and stop as soon as `limit` matching rows are found, which
        // produces the identical selection or set of documents scanned in the same table order.
        int pageSize = 200;
        int pageNumber = 0;
        org.springframework.data.domain.Page<DocumentRecord> page;
        do {
            page = documents.findAll(org.springframework.data.domain.PageRequest.of(pageNumber, pageSize));
            for (DocumentRecord document : page.getContent()) {
                if (!documentAuthorization.canViewDocument(requester, document)) continue;
                rows.add(fields.stream().map(field -> documentField(document, field)).toList());
                sourceIds.add(document.getId().toString());
                if (sourceIds.size() >= limit) break;
            }
            pageNumber++;
        } while (sourceIds.size() < limit && page.hasNext());
        return new RenderedReport(rows, sourceIds);
    }
    private String documentField(DocumentRecord document, String field) { return switch(field) { case "documentNumber" -> value(document.getDocumentNumber()); case "documentName" -> value(document.getDocumentName()); case "status" -> value(document.getStatus().getLabel()); case "department" -> value(document.getDepartment().getName()); case "businessUnit" -> value(document.getBusinessUnit().getName()); case "effectiveDate" -> value(document.getEffectiveDate()); default -> throw new IllegalArgumentException("REPORT_FIELD_NOT_ALLOWED"); }; }
    private byte[] render(String format, List<List<String>> rows) throws Exception { rows = com.eqms.service.report.ReportPresentationRenderer.withRowNumbers(rows); return switch(format) { case "CSV" -> renderCsv(rows).getBytes(StandardCharsets.UTF_8); case "XLSX" -> renderXlsx(rows); case "PDF" -> renderPdf(rows); default -> throw new IllegalArgumentException("REPORT_FORMAT_NOT_ALLOWED"); }; }
    private String renderCsv(List<List<String>> rows) { return com.eqms.service.report.ReportPresentationRenderer.csvText(rows); }
    private byte[] renderXlsx(List<List<String>> rows) throws Exception { try (XSSFWorkbook book=new XSSFWorkbook(); ByteArrayOutputStream out=new ByteArrayOutputStream()) { var sheet=book.createSheet("Report"); for(int r=0;r<rows.size();r++){var excelRow=sheet.createRow(r); for(int c=0;c<rows.get(r).size();c++) excelRow.createCell(c).setCellValue(rows.get(r).get(c));} for(int c=0;c<rows.getFirst().size();c++) sheet.autoSizeColumn(c); book.write(out); return out.toByteArray(); } }
    private byte[] renderPdf(List<List<String>> rows) throws Exception { return com.eqms.service.report.ReportPdfRenderer.render(rows); }
    private String mimeFor(String format) { return switch(format) { case "PDF" -> "application/pdf"; case "XLSX" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"; default -> "text/csv; charset=utf-8"; }; }
    private String value(Object value) { return value==null?"":String.valueOf(value); }
    private String safeFailureMessage(Exception exception) { return exception.getClass().getSimpleName()+": report generation failed"; }

    /** {@code full}: the choice to run without a filter (REPORT-FULL-RUN-2026-11-12). Missing means false. */
    public record RunRequest(String definitionCode, String format, Map<String,Object> parameters, List<String> fields, List<Map<String,String>> sort, Boolean full, String reason, String signatureToken) {
        public RunRequest(String definitionCode, String format, Map<String,Object> parameters, List<String> fields, List<Map<String,String>> sort, Boolean full) {
            this(definitionCode, format, parameters, fields, sort, full, null, null);
        }
        public RunRequest(String definitionCode, String format, Map<String,Object> parameters, List<String> fields, List<Map<String,String>> sort) {
            this(definitionCode, format, parameters, fields, sort, null, null, null);
        }
    }
    public record ScheduleRequest(String name, String definitionCode, String cronExpression, String format, Map<String,Object> parameters, List<String> fields, List<UUID> recipientUserIds) {}
    public record DownloadArtifact(String filename, String mimeType, byte[] bytes) {}
    private record RenderedReport(List<List<String>> rows, List<String> sourceDocumentIds) {}
}
