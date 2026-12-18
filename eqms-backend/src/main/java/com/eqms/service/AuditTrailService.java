package com.eqms.service;

import com.eqms.util.ConfigurationAuditPage;
import com.eqms.util.DateTimeFormatUtils;
import com.eqms.auth.CurrentUserService;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.dto.audittrail.AuditTrailDetailResponse;
import com.eqms.dto.audittrail.AuditTrailRecordResponse;
import com.eqms.dto.audittrail.AuditTrailUserOptionResponse;
import com.eqms.dto.audittrail.AuditTrailUserResponse;
import com.eqms.config.AuditRequestTimingFilter;
import com.eqms.dto.user.PageResponse;
import com.eqms.dto.user.PaginationResponse;
import com.eqms.entity.AuditLogChange;
import com.eqms.entity.AuditLog;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.ControlledCopyRecord;
import com.eqms.entity.UserAccount;
import com.eqms.repository.AuditLogChangeRepository;
import com.eqms.repository.AuditLogRepository;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.ControlledCopyRepository;
import com.eqms.repository.ControlledCopyDistributionBatchRepository;
import com.eqms.repository.UserAccountRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class AuditTrailService {

    private static final DateTimeFormatter FORMATTER = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss")
            .withZone(DateTimeFormatUtils.ZONE);
    private static final UUID AUDIT_TRAIL_SYSTEM_ENTITY_ID = UUID.nameUUIDFromBytes(
            "EQMS_AUDIT_TRAIL".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    private static final String AUDIT_VIEW_PERMISSION = "audit.view";
    private static final String AUDIT_EXPORT_PERMISSION = "audit.export";

    /**
     * {@code audit_logs.entity_type} was written with no single convention over time -- the same
     * concept appears as {@code DOCUMENT}/{@code documents}/{@code DocumentRecord},
     * {@code "Controlled Copy"}/{@code ControlledCopyRecord}, etc. Every read path (module filter,
     * entity-snapshot lookup, module label) normalises the value the same way -- upper-case, then
     * strip spaces and underscores -- and maps it through this table so a stored spelling and a
     * filter value always compare equal. Keys and values are already in the stripped-canonical
     * form. Anything not listed keeps its own stripped form.
     */
    private static final Map<String, String> ENTITY_TYPE_CANONICAL_ALIASES = Map.ofEntries(
            Map.entry("DOCUMENTS", "DOCUMENT"),
            Map.entry("DOCUMENTRECORD", "DOCUMENT"),
            Map.entry("DOCUMENTREVISION", "REVISION"),
            Map.entry("DOCUMENTREVISIONRECORD", "REVISION"),
            Map.entry("CONTROLLEDCOPYRECORD", "CONTROLLEDCOPY"),
            Map.entry("CONTROLLEDCOPYDISTRIBUTIONBATCHRECORD", "CONTROLLEDCOPYDISTRIBUTIONBATCH"),
            Map.entry("USERACCOUNT", "USER"),
            Map.entry("EMAILTEMPLATE", "EMAILTEMPLATE"),
            Map.entry("AUDITTRAIL", "AUDITTRAIL")
    );

    /** FE module value (upper, spaces/underscores stripped) -> stripped-canonical entity_type(s). */
    private static final Map<String, java.util.Set<String>> MODULE_ENTITY_TYPE_ALIASES = Map.ofEntries(
            Map.entry("DOCUMENT", java.util.Set.of("DOCUMENT")),
            Map.entry("REVISION", java.util.Set.of("REVISION")),
            Map.entry("USER", java.util.Set.of("USER")),
            Map.entry("ROLE", java.util.Set.of("ROLE")),
            Map.entry("PROMPT", java.util.Set.of("PROMPTSPECIFICATION", "PROMPTGENERATIONRUN", "GENERATEDARTIFACT")),
            Map.entry("CAPA", java.util.Set.of("CAPA")),
            Map.entry("DEVIATION", java.util.Set.of("DEVIATION")),
            Map.entry("TRAINING", java.util.Set.of("TRAINING")),
            Map.entry("CONTROLLEDCOPY", java.util.Set.of("CONTROLLEDCOPY")),
            Map.entry("CONTROLLEDCOPYDISTRIBUTIONBATCH", java.util.Set.of("CONTROLLEDCOPYDISTRIBUTIONBATCH")),
            Map.entry("SETTINGS", java.util.Set.of("SETTINGS", "SYSTEMCONFIGURATION", "SYSTEMCONFIGURATIONGENERAL", "SYSTEMCONFIGURATIONNAVIGATIONLABELS", "SYSTEMCONFIGURATIONSECURITY", "SYSTEMCONFIGURATIONNOTIFICATIONS", "SYSTEMCONFIGURATIONINTEGRATIONS", "SYSTEMCONFIGURATIONPREVIEWFILE", "SYSTEMCONFIGURATIONIMAGEWATERMARK", "SYSTEMCONFIGURATIONFEATURES", "SYSTEM"))
    );

    /**
     * The canonical UPPER_SNAKE spelling to STORE for a concept, keyed by stripped form. Applied at
     * write time (persistAudit / logExternal) so new rows stop drifting -- historically the same
     * concept was written as DOCUMENT / documents / DocumentRecord, "Controlled Copy" /
     * ControlledCopyRecord, USER / UserAccount, ... An unlisted value is stored trimmed but
     * otherwise unchanged (already-consistent codes like ACCESS_PROFILE, PUBLISHING_TEMPLATE).
     * Decision Log: agreed with QA to converge the machine value going forward; existing rows are
     * left untouched (immutable audit store) and remain resolvable via the strip-tolerant reads.
     */
    private static final Map<String, String> ENTITY_TYPE_STORAGE_CANONICAL = Map.ofEntries(
            Map.entry("DOCUMENT", "DOCUMENT"),
            Map.entry("DOCUMENTS", "DOCUMENT"),
            Map.entry("DOCUMENTRECORD", "DOCUMENT"),
            Map.entry("REVISION", "REVISION"),
            Map.entry("DOCUMENTREVISION", "REVISION"),
            Map.entry("DOCUMENTREVISIONRECORD", "REVISION"),
            Map.entry("USER", "USER"),
            Map.entry("USERACCOUNT", "USER"),
            Map.entry("CONTROLLEDCOPY", "CONTROLLED_COPY"),
            Map.entry("CONTROLLEDCOPYRECORD", "CONTROLLED_COPY"),
            Map.entry("CONTROLLEDCOPYDISTRIBUTIONBATCH", "CONTROLLED_COPY_DISTRIBUTION_BATCH"),
            Map.entry("CONTROLLEDCOPYDISTRIBUTIONBATCHRECORD", "CONTROLLED_COPY_DISTRIBUTION_BATCH"),
            Map.entry("CONTROLLEDCOPYEXPIRYLIMIT", "CONTROLLED_COPY_EXPIRY_LIMIT"),
            Map.entry("EMAILTEMPLATE", "EMAIL_TEMPLATE"),
            Map.entry("AUDITTRAIL", "AUDIT_TRAIL")
    );

    private static String stripEntityTypeKey(String value) {
        return value == null ? "" : value.trim().toUpperCase(Locale.ROOT).replace(" ", "").replace("_", "");
    }

    /** Canonical spelling to persist for a concept; unlisted values pass through trimmed. */
    private static String canonicalEntityTypeForStorage(String entityType) {
        if (!StringUtils.hasText(entityType)) {
            return entityType;
        }
        String canonical = ENTITY_TYPE_STORAGE_CANONICAL.get(stripEntityTypeKey(entityType));
        return canonical != null ? canonical : entityType.trim();
    }

    /** Stripped-canonical form of a stored/incoming entity_type, e.g. "Controlled Copy" -> "CONTROLLEDCOPY". */
    private static String canonicalEntityTypeKey(String value) {
        String stripped = stripEntityTypeKey(value);
        return ENTITY_TYPE_CANONICAL_ALIASES.getOrDefault(stripped, stripped);
    }

    /**
     * A module filter that survives the entity_type spelling drift: it strips spaces/underscores
     * and upper-cases the stored value in SQL, then matches the module's known canonical form(s).
     * Returns {@code null} for "All"/blank so the caller adds no predicate.
     */
    private static Predicate buildModuleFilterPredicate(
            jakarta.persistence.criteria.CriteriaBuilder builder,
            jakarta.persistence.criteria.Root<AuditLog> root,
            String module
    ) {
        if (!StringUtils.hasText(module) || "All".equalsIgnoreCase(module.trim())) {
            return null;
        }
        String moduleKey = stripEntityTypeKey(module);
        Expression<String> canon = builder.function("replace", String.class,
                builder.function("replace", String.class,
                        builder.upper(root.get("entityType")),
                        builder.literal(" "), builder.literal("")),
                builder.literal("_"), builder.literal(""));
        if ("SYSTEM".equals(moduleKey)) {
            return builder.or(
                    canon.in("SESSION", "AUTH", "AUTHENTICATION"),
                    builder.isNull(root.get("entityType")),
                    builder.equal(root.get("entityType"), "")
            );
        }
        java.util.Set<String> aliases = MODULE_ENTITY_TYPE_ALIASES.get(moduleKey);
        if (aliases == null || aliases.isEmpty()) {
            // Unknown module -- exact match on the normalised value itself (e.g. ACCESS_PROFILE).
            return builder.equal(canon, moduleKey);
        }
        return canon.in(aliases);
    }

    private final AuditLogRepository auditLogRepository;
    private final AuditLogChangeRepository auditLogChangeRepository;
    private final CurrentUserService currentUserService;
    private final UserAccountRepository userAccountRepository;
    private final DocumentRecordRepository documentRecordRepository;
    private final DocumentRevisionRepository documentRevisionRepository;
    private final ControlledCopyRepository controlledCopyRepository;
    private final ControlledCopyDistributionBatchRepository controlledCopyDistributionBatchRepository;
    private final com.eqms.repository.ControlledCopyExpiryLimitRepository controlledCopyExpiryLimitRepository;
    private final PermissionEvaluationService permissionEvaluationService;
    // Field-injected for the same reason as other lightweight helper dependencies added
    // incrementally to this service -- only used by buildActorSnapshot's Access Profile snapshot.
    @org.springframework.beans.factory.annotation.Autowired
    private com.eqms.repository.UserAccessProfileRepository userAccessProfileRepository;

    @org.springframework.beans.factory.annotation.Autowired
    private AuditReferences references;
    /**
     * Resolve lazily because document authorization itself records/reads audit
     * information.  Eager constructor injection creates a Spring bean cycle
     * during startup (AuditTrailService -> DocumentAuthorizationService ->
     * workflow policy -> AuditTrailService).
     */
    private final ObjectProvider<DocumentAuthorizationService> documentAuthorizationServiceProvider;
    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<com.eqms.service.training.TrainingAuditAccess> trainingAuditAccess;

    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<com.eqms.service.onlinerecord.OnlineRecordService> onlineRecordService;
    /** Resolved lazily: the Training impact service writes audit records itself. */
    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<com.eqms.service.training.TrainingImpactService> trainingImpactService;
    /** Resolved lazily: the Uncontrolled Copy service writes audit records itself. */
    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<UncontrolledCopyService> uncontrolledCopyService;

    /** Resolved lazily: the report service writes audit records itself. */
    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<ReportPlatformService> reportPlatformService;

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    @org.springframework.beans.factory.annotation.Autowired
    private com.eqms.auth.TokenService tokenService;

    // @Lazy breaks the circular dependency: ElectronicSignatureService's constructor already
    // depends on AuditTrailService.
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private ElectronicSignatureService electronicSignatureService;

    public AuditTrailService(
            AuditLogRepository auditLogRepository,
            AuditLogChangeRepository auditLogChangeRepository,
            CurrentUserService currentUserService,
            UserAccountRepository userAccountRepository,
            DocumentRecordRepository documentRecordRepository,
            DocumentRevisionRepository documentRevisionRepository,
            ControlledCopyRepository controlledCopyRepository,
            ControlledCopyDistributionBatchRepository controlledCopyDistributionBatchRepository,
            com.eqms.repository.ControlledCopyExpiryLimitRepository controlledCopyExpiryLimitRepository,
            PermissionEvaluationService permissionEvaluationService,
            ObjectProvider<DocumentAuthorizationService> documentAuthorizationServiceProvider
    ) {
        this.auditLogRepository = auditLogRepository;
        this.auditLogChangeRepository = auditLogChangeRepository;
        this.currentUserService = currentUserService;
        this.userAccountRepository = userAccountRepository;
        this.documentRecordRepository = documentRecordRepository;
        this.documentRevisionRepository = documentRevisionRepository;
        this.controlledCopyRepository = controlledCopyRepository;
        this.controlledCopyDistributionBatchRepository = controlledCopyDistributionBatchRepository;
        this.controlledCopyExpiryLimitRepository = controlledCopyExpiryLimitRepository;
        this.permissionEvaluationService = permissionEvaluationService;
        this.documentAuthorizationServiceProvider = documentAuthorizationServiceProvider;
    }

    @Transactional(readOnly = true)
    public PageResponse<AuditTrailRecordResponse> list(
            String search,
            String module,
            String action,
            String user,
            String severity,
            String documentNumber,
            String entityId,
            String status,
            String ipAddress,
            Boolean eSignatureOnly,
            String dateFrom,
            String dateTo,
            String sortBy,
            String sortDirection,
            int page,
            int limit
    ) {
        if (StringUtils.hasText(entityId) && StringUtils.hasText(module)
                && ("DOCUMENT".equalsIgnoreCase(module) || "REVISION".equalsIgnoreCase(module))) {
            requireScopedEntityView(module, entityId);
        } else {
            requireAuditView();
        }
        return listQuery(search, module, action, user, severity, documentNumber, entityId, status, ipAddress,
                eSignatureOnly, dateFrom, dateTo, sortBy, sortDirection, page, limit);
    }

    /**
     * Shared database query for the interactive register and an authorized
     * export. Authorization is deliberately performed by the public caller:
     * {@code audit.export} is a distinct entitlement and must not be silently
     * made dependent on {@code audit.view} while retaining the same data scope.
     */
    private PageResponse<AuditTrailRecordResponse> listQuery(
            String search,
            String module,
            String action,
            String user,
            String severity,
            String documentNumber,
            String entityId,
            String status,
            String ipAddress,
            Boolean eSignatureOnly,
            String dateFrom,
            String dateTo,
            String sortBy,
            String sortDirection,
            int page,
            int limit
    ) {
        return listQuery(search, module, action, user, severity, documentNumber, entityId, status, ipAddress,
                eSignatureOnly, dateFrom, dateTo, sortBy, sortDirection, page, limit, null);
    }

    private PageResponse<AuditTrailRecordResponse> listQuery(
            String search, String module, String action, String user, String severity, String documentNumber,
            String entityId, String status, String ipAddress, Boolean eSignatureOnly, String dateFrom, String dateTo,
            String sortBy, String sortDirection, int page, int limit, Specification<AuditLog> scope
    ) {
        AuditTrailDateRange resolvedDateRange = scope != null && !StringUtils.hasText(dateFrom) && !StringUtils.hasText(dateTo)
                ? new AuditTrailDateRange(null, null) : resolveAuditTrailDateRange(dateFrom, dateTo);
        String sortProperty;
        String key = StringUtils.hasText(sortBy) ? sortBy.trim().toLowerCase(Locale.ROOT) : "timestamp";
        switch (key) {
            case "user":
            case "fullname":
                sortProperty = "actedBy.fullName";
                break;
            case "module":
                sortProperty = "entityType";
                break;
            case "action":
                sortProperty = "actionType";
                break;
            case "entityid":
                sortProperty = "entityId";
                break;
            case "description":
                sortProperty = "comment";
                break;
            default:
                sortProperty = "createdAt";
                break;
        }

        Sort.Direction direction = "desc".equalsIgnoreCase(sortDirection) ? Sort.Direction.DESC : Sort.Direction.ASC;
        Sort sort = Sort.by(direction, sortProperty);
        if (!"createdAt".equals(sortProperty)) {
            sort = sort.and(Sort.by(Sort.Direction.DESC, "createdAt"));
        }

        int safePage = Math.max(page, 1);
        int safeLimit = Math.max(limit, 1);
        Pageable pageable = PageRequest.of(safePage - 1, safeLimit, sort);

        UUID numbered = references.recordNumbered(search);
        Specification<AuditLog> spec = (root, query, builder) -> {
            List<Predicate> predicates = new ArrayList<>();

            // 1. Search filter
            if (StringUtils.hasText(search)) {
                String likePattern = "%" + search.toLowerCase(Locale.ROOT) + "%";
                List<Predicate> searchPredicates = new ArrayList<>();
                if (numbered != null) searchPredicates.add(builder.equal(root.get("id"), numbered));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("entityType"), likePattern));
                // The name of the record too (a template number, a document number), so a record can be found by what people call it.
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("entityName"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("actionType"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("comment"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("fromStatus"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("toStatus"), likePattern));
                // The number of the object, and the words of the columns as they are shown: the type ("Report File"), the module ("Document Control") and the action ("Approve").
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("entityCode"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, root.get("documentNumber"), likePattern));
                String shownTerm = search.toLowerCase(Locale.ROOT).trim();
                List<String> typesShown = distinctEntityTypes().stream()
                        .filter(type -> com.eqms.util.AuditObjectCatalog.typeLabel(type).toLowerCase(Locale.ROOT).contains(shownTerm)
                                || com.eqms.util.AuditMenuModule.forEntityType(type).toLowerCase(Locale.ROOT).contains(shownTerm))
                        .toList();
                if (!typesShown.isEmpty()) searchPredicates.add(root.get("entityType").in(typesShown));
                List<String> actionsShown = distinctActionTypes().stream()
                        .filter(code -> com.eqms.util.AuditActionVerb.of(code).toLowerCase(Locale.ROOT).contains(shownTerm))
                        .toList();
                if (!actionsShown.isEmpty()) searchPredicates.add(root.get("actionType").in(actionsShown));
                
                Join<AuditLog, UserAccount> actedByJoin = root.join("actedBy", JoinType.LEFT);
                searchPredicates.add(com.eqms.util.SearchText.like(builder, actedByJoin.get("fullName"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, actedByJoin.get("username"), likePattern));
                searchPredicates.add(com.eqms.util.SearchText.like(builder, actedByJoin.get("employeeCode"), likePattern));
                
                predicates.add(builder.or(searchPredicates.toArray(new Predicate[0])));
            }

            // 2. Module filter -- normalisation-tolerant (see buildModuleFilterPredicate)
            // "menu:Document Control" selects what the Module column calls that; any other value names kinds of record
            Predicate modulePredicate = module != null && module.startsWith(MENU_MODULE_PREFIX)
                    ? menuModulePredicate(builder, root, module.substring(MENU_MODULE_PREFIX.length()))
                    : buildModuleFilterPredicate(builder, root, module);
            if (modulePredicate != null) {
                predicates.add(modulePredicate);
            }

            // 3. Action filter
            if (StringUtils.hasText(action) && !"All".equalsIgnoreCase(action)) {
                String normalizedAction = action.trim().toUpperCase(Locale.ROOT);
                Expression<String> actionTypeUpper = builder.upper(root.get("actionType"));
                String verbFilter = com.eqms.util.AuditActionVerb.verbs().stream().filter(verb -> verb.equalsIgnoreCase(action.trim())).findFirst().orElse(null);
                if (verbFilter != null) {
                    // The Action column and its filter use one small vocabulary of verbs; a verb selects every action code it names.
                    List<String> codesOfVerb = com.eqms.util.AuditActionVerb.codesOf(verbFilter, distinctActionTypes()).stream().map(code -> code.toUpperCase(Locale.ROOT)).toList();
                    predicates.add(codesOfVerb.isEmpty() ? builder.disjunction() : actionTypeUpper.in(codesOfVerb));
                } else switch (normalizedAction) {
                    case "CREATE":
                        predicates.add(builder.equal(actionTypeUpper, "CREATE"));
                        break;
                    case "UPDATE":
                        predicates.add(builder.or(
                            builder.equal(actionTypeUpper, "UPDATE"),
                            builder.isNull(root.get("actionType")),
                            builder.equal(root.get("actionType"), "")
                        ));
                        break;
                    case "DELETE":
                        predicates.add(builder.equal(actionTypeUpper, "DELETE"));
                        break;
                    case "REPLACE":
                        predicates.add(builder.equal(actionTypeUpper, "REPLACE"));
                        break;
                    case "APPROVE":
                        predicates.add(actionTypeUpper.in("APPROVE_COMPLETE", "APPROVE"));
                        break;
                    case "REJECT":
                        predicates.add(actionTypeUpper.in("APPROVE_REJECT", "REJECT"));
                        break;
                    case "REVIEW":
                        predicates.add(actionTypeUpper.in("REVIEW_COMPLETE", "REVIEW"));
                        break;
                    case "PUBLISH":
                        predicates.add(actionTypeUpper.in("PUBLISH", "PUBLISH_TO_EFFECTIVE"));
                        break;
                    case "ARCHIVE":
                        predicates.add(builder.equal(actionTypeUpper, "ARCHIVE"));
                        break;
                    case "RESTORE":
                        predicates.add(builder.equal(actionTypeUpper, "RESTORE"));
                        break;
                    case "LOGIN":
                        predicates.add(builder.equal(actionTypeUpper, "LOGIN"));
                        break;
                    case "LOGOUT":
                        predicates.add(builder.equal(actionTypeUpper, "LOGOUT"));
                        break;
                    case "EXPORT":
                        predicates.add(builder.equal(actionTypeUpper, "EXPORT"));
                        break;
                    case "DOWNLOAD":
                        predicates.add(builder.equal(actionTypeUpper, "DOWNLOAD"));
                        break;
                    case "VIEW":
                        predicates.add(actionTypeUpper.in("VIEW", "OPEN", "PREVIEW", "OPEN_PREVIEW", "VIEW_PAGE"));
                        break;
                    case "OPEN":
                        predicates.add(actionTypeUpper.in("OPEN", "VIEW", "OPEN_PREVIEW", "OPEN_EDIT_ONLINE", "OPEN_PUBLISHING_WORKSPACE"));
                        break;
                    case "PREVIEW":
                        predicates.add(actionTypeUpper.in("PREVIEW", "VIEW", "OPEN_PREVIEW", "GENERATE_PUBLISHING_PREVIEW"));
                        break;
                    case "OPEN PREVIEW":
                        predicates.add(actionTypeUpper.in("OPEN_PREVIEW", "PREVIEW", "VIEW"));
                        break;
                    case "VIEW PAGE":
                        predicates.add(builder.equal(actionTypeUpper, "VIEW_PAGE"));
                        break;
                    case "CLOSE PREVIEW":
                        predicates.add(builder.equal(actionTypeUpper, "CLOSE_PREVIEW"));
                        break;
                    case "UPLOAD":
                        predicates.add(actionTypeUpper.in("UPLOAD", "UPLOAD_FILE", "REVISION_SOURCE_FILE_UPLOADED", "UPLOAD_TO_OFFICE_ONLINE", "EDIT_ONLINE_SYNCED_BACK_TO_MINIO", "REVIEW_PDF_GENERATED"));
                        break;
                    case "UPLOAD TO OFFICE ONLINE":
                        predicates.add(builder.equal(actionTypeUpper, "UPLOAD_TO_OFFICE_ONLINE"));
                        break;
                    case "GENERATE":
                        predicates.add(actionTypeUpper.in("GENERATE", "GENERATE_PUBLISHING_PREVIEW", "REVIEW_PDF_GENERATED"));
                        break;
                    case "ASSIGN":
                        predicates.add(builder.equal(actionTypeUpper, "ASSIGN"));
                        break;
                    case "UNASSIGN":
                        predicates.add(builder.equal(actionTypeUpper, "UNASSIGN"));
                        break;
                    case "ENABLE":
                        predicates.add(builder.equal(actionTypeUpper, "ENABLE"));
                        break;
                    case "DISABLE":
                        predicates.add(builder.equal(actionTypeUpper, "DISABLE"));
                        break;
                    case "CANCEL":
                        predicates.add(builder.equal(actionTypeUpper, "CANCEL"));
                        break;
                    case "REOPEN":
                    case "REOPENED":
                        predicates.add(builder.equal(actionTypeUpper, "REOPEN"));
                        break;
                    case "OBSOLETE":
                    case "OBSOLETED":
                        predicates.add(builder.equal(actionTypeUpper, "OBSOLETE"));
                        break;
                    case "E-SIGNATURE SUCCESS":
                        predicates.add(builder.equal(actionTypeUpper, "SIGNATURE_SUCCESS"));
                        break;
                    case "E-SIGNATURE FAILED":
                        predicates.add(builder.equal(actionTypeUpper, "SIGNATURE_FAILED"));
                        break;
                    case "CHANGE PERMISSION":
                        predicates.add(builder.equal(actionTypeUpper, "CHANGE_PERMISSION"));
                        break;
                    case "CHANGE SYSTEM CONFIGURATION":
                        predicates.add(builder.equal(actionTypeUpper, "CHANGE_CONFIGURATION"));
                        break;
                    case "SUBMIT":
                        predicates.add(actionTypeUpper.in("SUBMIT", "SUBMIT_FOR_REVIEW", "SUBMIT_REVIEW"));
                        break;
                    case "FAILED LOGIN":
                        predicates.add(builder.equal(actionTypeUpper, "FAILED_LOGIN"));
                        break;
                    case "REPLACE FILE":
                        predicates.add(builder.equal(actionTypeUpper, "REPLACE_FILE"));
                        break;
                    case "UPDATE METADATA":
                        predicates.add(builder.equal(actionTypeUpper, "UPDATE_METADATA"));
                        break;
                    case "ADD WORKING NOTE":
                        predicates.add(builder.equal(actionTypeUpper, "ADD_WORKING_NOTE"));
                        break;
                    case "DELETE WORKING NOTE":
                        predicates.add(builder.equal(actionTypeUpper, "DELETE_WORKING_NOTE"));
                        break;
                    case "DOWNLOAD EVIDENCE":
                        predicates.add(builder.equal(actionTypeUpper, "DOWNLOAD_EVIDENCE"));
                        break;
                    default:
                        predicates.add(builder.equal(actionTypeUpper, normalizedAction));
                        break;
                }
            }

            // 4. User filter
            java.util.UUID accountId = accountIdOf(user);
            if (accountId != null) {
                // The User Profile asks for one account (its id): every record of that account, and no other account whose name merely contains the same letters.
                // A few older rows hold only the user name, not the account: they are included when the user name is exactly this account's.
                Join<AuditLog, UserAccount> actedByJoin = root.join("actedBy", JoinType.LEFT);
                UserAccount account = entityManager.find(UserAccount.class, accountId);
                Predicate byAccount = builder.equal(actedByJoin.get("id"), accountId);
                if (account != null && StringUtils.hasText(account.getUsername())) {
                    byAccount = builder.or(byAccount, builder.and(builder.isNull(actedByJoin.get("id")),
                            builder.equal(builder.lower(root.get("username")), account.getUsername().toLowerCase(Locale.ROOT))));
                }
                predicates.add(byAccount);
            } else if (StringUtils.hasText(user)) {
                String likePattern = "%" + user.toLowerCase(Locale.ROOT) + "%";
                Join<AuditLog, UserAccount> actedByJoin = root.join("actedBy", JoinType.LEFT);
                predicates.add(builder.or(
                    com.eqms.util.SearchText.like(builder, actedByJoin.get("fullName"), likePattern),
                    com.eqms.util.SearchText.like(builder, actedByJoin.get("username"), likePattern),
                    com.eqms.util.SearchText.like(builder, actedByJoin.get("employeeCode"), likePattern)
                ));
            }

            // 5. Severity filter
            if (StringUtils.hasText(severity) && !"All".equalsIgnoreCase(severity)) {
                String normalizedSeverity = severity.trim().toUpperCase(Locale.ROOT);
                Expression<String> actionTypeUpper = builder.upper(root.get("actionType"));
                List<String> highActionTypes = List.of("DELETE", "APPROVE_REJECT", "REJECT", "DISABLE", "CANCEL");
                List<String> mediumActionTypes = List.of(
                    "APPROVE_COMPLETE", "APPROVE", "PUBLISH", "ENABLE", "CREATE", "UPDATE",
                    "UPLOAD", "UPLOAD_FILE", "REVISION_SOURCE_FILE_UPLOADED", "UPLOAD_TO_OFFICE_ONLINE", "EDIT_ONLINE_SYNCED_BACK_TO_MINIO", "REVIEW_PDF_GENERATED",
                    "ASSIGN", "REVIEW_COMPLETE", "REVIEW", "GENERATE", "OPEN_EDIT_ONLINE"
                );
                
                if ("HIGH".equals(normalizedSeverity)) {
                    predicates.add(actionTypeUpper.in(highActionTypes));
                } else if ("MEDIUM".equals(normalizedSeverity)) {
                    predicates.add(builder.or(
                        actionTypeUpper.in(mediumActionTypes),
                        builder.isNull(root.get("actionType")),
                        builder.equal(root.get("actionType"), "")
                    ));
                } else if ("LOW".equals(normalizedSeverity)) {
                    predicates.add(builder.not(
                        builder.or(
                            actionTypeUpper.in(highActionTypes),
                            actionTypeUpper.in(mediumActionTypes),
                            builder.isNull(root.get("actionType")),
                            builder.equal(root.get("actionType"), "")
                        )
                    ));
                }
            }

            // 6. Document Number filter (entityName, entityId, comment, documentNumber)
            if (StringUtils.hasText(documentNumber)) {
                String likePattern = "%" + documentNumber.toLowerCase(Locale.ROOT) + "%";
                List<Predicate> documentPredicates = new ArrayList<>();
                documentPredicates.add(com.eqms.util.SearchText.like(builder, root.get("entityName"), likePattern));
                documentPredicates.add(com.eqms.util.SearchText.like(builder, root.get("comment"), likePattern));
                documentPredicates.add(com.eqms.util.SearchText.like(builder, root.get("documentNumber"), likePattern));
                try {
                    UUID parsedEntityId = UUID.fromString(documentNumber.trim());
                    documentPredicates.add(builder.equal(root.get("entityId"), parsedEntityId));
                } catch (IllegalArgumentException ignored) {
                    // Not a UUID, skip entityId match.
                }
                predicates.add(builder.or(
                    documentPredicates.toArray(new Predicate[0])
                ));
            }

            // 6b. Entity ID filter
            if (StringUtils.hasText(entityId)) {
                try {
                    UUID parsedEntityId = UUID.fromString(entityId.trim());
                    predicates.add(builder.equal(root.get("entityId"), parsedEntityId));
                } catch (IllegalArgumentException ignored) {
                    // Ignore invalid UUID values to keep filtering resilient.
                }
            }

            // 7. Status filter
            if (StringUtils.hasText(status)) {
                String likePattern = "%" + status.toLowerCase(Locale.ROOT) + "%";
                predicates.add(builder.or(
                    com.eqms.util.SearchText.like(builder, root.get("fromStatus"), likePattern),
                    com.eqms.util.SearchText.like(builder, root.get("toStatus"), likePattern),
                    com.eqms.util.SearchText.like(builder, root.get("comment"), likePattern)
                ));
            }

            // 8. IP Address filter
            if (StringUtils.hasText(ipAddress)) {
                String likePattern = "%" + ipAddress.toLowerCase(Locale.ROOT) + "%";
                predicates.add(com.eqms.util.SearchText.like(builder, root.get("ipAddress"), likePattern));
            }

            // 9. E-Signature Only filter
            if (eSignatureOnly != null) {
                predicates.add(eSignatureOnly
                        ? builder.isTrue(root.get("electronicSignatureApplied"))
                        : builder.isFalse(root.get("electronicSignatureApplied")));
            }

            // 10. Date boundary filters
            // an audit number names one record: it is found whatever date range the screen still holds
            if (numbered == null && resolvedDateRange.from() != null) {
                Instant from = resolvedDateRange.from();
                if (from != null) {
                    predicates.add(builder.greaterThanOrEqualTo(root.get("createdAt"), from));
                }
            }
            if (numbered == null && resolvedDateRange.to() != null) {
                Instant to = resolvedDateRange.to();
                if (to != null) {
                    predicates.add(builder.lessThanOrEqualTo(root.get("createdAt"), to));
                }
            }

            return builder.and(predicates.toArray(new Predicate[0]));
        };

        Page<AuditLog> pageResult = auditLogRepository.findAll(scope == null ? spec : spec.and(scope), pageable);
        List<AuditTrailRecordResponse> data = mapRows(pageResult.getContent());

        return new PageResponse<>(
                data,
                new PaginationResponse(safePage, safeLimit, pageResult.getTotalElements(), pageResult.getTotalPages())
        );
    }

    @Transactional(readOnly = true)
    public AuditTrailDetailResponse getById(UUID id) {
        requireAuditView();
        return auditLogRepository.findById(id)
                .map(this::toDetailResponse)
                .orElseThrow(() -> new IllegalArgumentException("Audit trail record not found"));
    }

    @Transactional(readOnly = true)
    public List<AuditTrailRecordResponse> getByEntity(String module, UUID entityId) {
        requireEntityAuditView(module, entityId);
        return getByEntityForAuthorizedDocument(module, entityId);
    }

    /** Same object authorization as the detail endpoint, with filtering/counting/paging in the database. */
    @Transactional(readOnly = true)
    public PageResponse<AuditTrailRecordResponse> getEntityPage(String module, UUID entityId, boolean includeChildren,
            String search, String action, String user, Boolean eSignatureOnly, String dateFrom, String dateTo,
            String sortBy, String sortDirection, int page, int limit) {
        requireEntityAuditView(module, entityId);
        String normalized = module.trim().toUpperCase(Locale.ROOT).replace('_', ' ');
        java.util.Set<UUID> childIds = new java.util.HashSet<>();
        String childType = "CONTROLLEDCOPY";
        if (includeChildren && "REPORT RUN".equals(normalized)) {
            // The files of a run have their own entries (download, preview, verification, legal hold); they are part of the history of the run.
            childType = "REPORTARTIFACT";
            childIds.addAll(reportPlatformService.getObject().artifactIdsOfRun(entityId));
        }
        if (includeChildren && "DOCUMENT".equals(normalized)) {
            // The history of a document includes the entries of its revisions (one source: the Audit Trail), each only if the person may open that revision's own Audit Trail tab.
            childType = "REVISION";
            for (DocumentRevisionRecord revision : documentRevisionRepository.findAllByDocument_IdOrderByCreatedAtDesc(entityId)) {
                try {
                    requireScopedEntityView("Revision", revision.getId().toString());
                    childIds.add(revision.getId());
                } catch (AccessDeniedException denied) {
                    // this revision is not visible to the person: its entries stay out of the document's history
                }
            }
        }
        final String childEntityType = childType;
        if (includeChildren && "CONTROLLED COPY DISTRIBUTION BATCH".equals(normalized)) {
            UserAccount actor = currentUserService.requireCurrentUser();
            controlledCopyRepository.findAllByDistributionBatch_IdOrderByCopyNumberAsc(entityId).stream()
                    .filter(copy -> documentAuthorizationServiceProvider.getObject().canViewControlledCopy(actor, copy))
                    .map(ControlledCopyRecord::getId).forEach(childIds::add);
        }
        Specification<AuditLog> scope = (root, query, cb) -> {
            var canonicalType = cb.function("replace", String.class, cb.function("replace", String.class,
                    cb.upper(root.get("entityType")), cb.literal(" "), cb.literal("")), cb.literal("_"), cb.literal(""));
            var own = cb.and(cb.equal(canonicalType, stripEntityTypeKey(module)), cb.equal(root.get("entityId"), entityId));
            if (childIds.isEmpty()) return own;
            return cb.or(own, cb.and(cb.equal(canonicalType, childEntityType), root.get("entityId").in(childIds)));
        };
        return listQuery(search, null, action, user, null, null, null, null, null,
                eSignatureOnly, dateFrom, dateTo, sortBy, sortDirection, page, limit, scope);
    }

    /**
     * Detail audit tabs are object-scoped. Users who can view a controlled copy
     * must not also need the global audit.view permission just to inspect that
     * copy's history.
     */
    private void requireEntityAuditView(String module, UUID entityId) {
        if (module == null || entityId == null) {
            throw new AccessDeniedException("Invalid audit entity reference");
        }
        String normalized = module.trim().toUpperCase(Locale.ROOT).replace('_', ' ');
        UserAccount actor = currentUserService.requireCurrentUser();
        if (normalized.equals("CONTROLLED COPY") || normalized.equals("CONTROLLED COPY DISTRIBUTION BATCH")) {
            if (normalized.equals("CONTROLLED COPY")) {
                ControlledCopyRecord copy = controlledCopyRepository.findById(entityId)
                        .orElseThrow(() -> new AccessDeniedException("Controlled copy audit access denied"));
                if (!documentAuthorizationServiceProvider.getObject().canSeeControlledCopyRecord(actor, copy)) {
                    throw new AccessDeniedException("Controlled copy audit access denied");
                }
            } else {
                controlledCopyDistributionBatchRepository.findById(entityId)
                        .orElseThrow(() -> new AccessDeniedException("Controlled copy batch audit access denied"));
                if (!documentAuthorizationServiceProvider.getObject().canViewControlledCopyBatch(actor)) {
                    throw new AccessDeniedException("Controlled copy batch audit access denied");
                }
            }
            return;
        }
        // Training records: the Audit Trail tab is part of the detail screen, so whoever may open the record may read its audit trail (no separate permission)
        if (normalized.startsWith("TRAINING ") && trainingAuditAccess.getObject().require(actor, module, entityId)) {
            return;
        }
        // The same rule for every other screen that carries an Audit Trail tab: the tab is part of the screen, so whoever may open the screen may
        // read all of its Audit Trail, with no separate audit permission (owner rule 2026-11-07). The check is the one the screen's own read applies.
        switch (normalized) {
            case "UNCONTROLLED COPY" -> {
                if (!uncontrolledCopyService.getObject().canViewAudit(actor, entityId)) {
                    throw new AccessDeniedException("Uncontrolled copy audit access denied");
                }
                return;
            }
            case "ACCESS PROFILE" -> {
                requireScreenPermission(actor, "Access profile", "security.access_profiles.view", "security.access_profiles.update", "security.access_profiles.assign");
                return;
            }
            case "PERMISSION SET" -> {
                requireScreenPermission(actor, "Permission set", "security.permission_sets.view", "security.permission_sets.update");
                return;
            }
            case "REPORT DEFINITION" -> {
                // The Audit Trail tab is part of the page of a report template: whoever may open the page may read it.
                requireScreenPermission(actor, "Report template", "reports.definition.view", "reports.definition.manage", "reports.definition.approve");
                return;
            }
            case "REPORT RUN" -> {
                // The Audit Trail tab is part of Report Run Details: whoever may open the run may read it (the check is the one the run's own read applies).
                if (!reportPlatformService.getObject().canViewRunAudit(actor, entityId)) {
                    throw new AccessDeniedException("Report run audit access denied");
                }
                return;
            }
            case "ONLINE RECORD" -> {
                // The Audit Trail tab is part of Online Record Details: whoever may open the record may read it.
                if (!onlineRecordService.getObject().canViewAudit(actor, entityId)) {
                    throw new AccessDeniedException("Online record audit access denied");
                }
                return;
            }
            case "BACKUP RESTORE" -> {
                requireScreenPermission(actor, "Restore request", "backup.module.view");
                return;
            }
            case "SYSTEM CONFIGURATION GENERAL", "SYSTEM CONFIGURATION NAVIGATION LABELS", "SYSTEM CONFIGURATION SECURITY", "SYSTEM CONFIGURATION NOTIFICATIONS",
                 "SYSTEM CONFIGURATION INTEGRATIONS", "SYSTEM CONFIGURATION PREVIEW FILE", "SYSTEM CONFIGURATION IMAGE WATERMARK", "SYSTEM CONFIGURATION FEATURES" -> {
                // The History tab of a page of Configuration is part of that page: whoever may open the page may read its history (the rule of every other Audit Trail tab; V806 gave each page its own permissions).
                for (ConfigurationAuditPage configurationPage : ConfigurationAuditPage.values()) {
                    if (normalized.equals("SYSTEM CONFIGURATION " + configurationPage.name().replace('_', ' '))) {
                        requireScreenPermission(actor, "Configuration", configurationPage.viewPermission(), configurationPage.managePermission());
                        return;
                    }
                }
                requireScreenPermission(actor, "Configuration", "settings.config_general.view");
                return;
            }
            case "DOCUMENT", "REVISION" -> {
                // GMP decision: the Audit Trail tab is folded into Document/Revision detail access --
                // no separate documents.document.view_audit / global audit.view permission exists anymore.
                // Whoever can view the Document or Revision (Author, Co-author, Reviewer/Approver, Admin/DCO,
                // or a broad viewer via Record visibility = "All") can see its Audit Trail tab.
                try {
                    requireScopedEntityView(module, entityId.toString());
                } catch (AccessDeniedException denied) {
                    // The Audit Trail tab of a Document Impact Assessment line shows its document's entries: whoever may open such a line reads them (owner 2026-12-04).
                    com.eqms.service.training.TrainingImpactService lines = trainingImpactService == null ? null : trainingImpactService.getIfAvailable();
                    if (!"DOCUMENT".equals(normalized) || lines == null || !lines.canOpenALineOf(actor, entityId)) throw denied;
                }
                return;
            }
            default -> {
                // A kind of record with no screen of its own that is known here: only the global Audit Trail permission opens it. Before, any such
                // kind was looked up as a Revision, which failed for everyone with a misleading "Revision audit access denied".
                requireAuditView();
            }
        }
    }

    private void requireScreenPermission(UserAccount actor, String screen, String... permissions) {
        if (!permissionEvaluationService.hasAnyPermission(actor, permissions)) {
            throw new AccessDeniedException(screen + " audit access denied");
        }
    }

    /**
     * DocumentService performs object-level authorization before calling this method. Keeping this
     * separate prevents the document detail audit tab from becoming a system-wide audit permission.
     */
    List<AuditTrailRecordResponse> getByEntityForAuthorizedDocument(String module, UUID entityId) {
        return mapRows(auditLogRepository.findAllByNormalizedEntityTypeAndEntityId(module, entityId));
    }

    @Transactional(readOnly = true)
    public List<AuditTrailUserOptionResponse> listUsers(String module, String documentNumber, String entityId) {
        requireAuditView();

        // Previously: auditLogRepository.findAll(spec, sort) hydrated EVERY matching audit row (the
        // whole table for the common "no filter" case, and growing) plus a findById per row via
        // resolveActorSnapshot, just to derive the distinct actor list for a filter dropdown. This
        // selects only the four stored actor columns, DISTINCT, in one query -- no entity
        // hydration, no per-row lookups. The stored snapshot columns are what the dropdown needs;
        // live re-enrichment was never required here.
        jakarta.persistence.criteria.CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        jakarta.persistence.criteria.CriteriaQuery<jakarta.persistence.Tuple> cq = cb.createTupleQuery();
        jakarta.persistence.criteria.Root<AuditLog> root = cq.from(AuditLog.class);
        List<Predicate> predicates = new ArrayList<>();

        Predicate modulePredicate = buildModuleFilterPredicate(cb, root, module);
        if (modulePredicate != null) {
            predicates.add(modulePredicate);
        }
        if (StringUtils.hasText(documentNumber)) {
            String likePattern = "%" + documentNumber.toLowerCase(Locale.ROOT) + "%";
            List<Predicate> documentPredicates = new ArrayList<>();
            documentPredicates.add(com.eqms.util.SearchText.like(cb, root.get("entityName"), likePattern));
            documentPredicates.add(com.eqms.util.SearchText.like(cb, root.get("comment"), likePattern));
            documentPredicates.add(com.eqms.util.SearchText.like(cb, root.get("documentNumber"), likePattern));
            try {
                documentPredicates.add(cb.equal(root.get("entityId"), UUID.fromString(documentNumber.trim())));
            } catch (IllegalArgumentException ignored) {
                // not a UUID
            }
            predicates.add(cb.or(documentPredicates.toArray(new Predicate[0])));
        }
        if (StringUtils.hasText(entityId)) {
            try {
                predicates.add(cb.equal(root.get("entityId"), UUID.fromString(entityId.trim())));
            } catch (IllegalArgumentException ignored) {
                // not a UUID
            }
        }

        cq.multiselect(
                root.get("userId"),
                root.get("username"),
                root.get("employeeCode"),
                root.get("userFullName")
        ).distinct(true);
        if (!predicates.isEmpty()) {
            cq.where(predicates.toArray(new Predicate[0]));
        }

        Map<String, AuditTrailUserOptionResponse> unique = new LinkedHashMap<>();
        for (jakarta.persistence.Tuple row : entityManager.createQuery(cq).getResultList()) {
            UUID userId = row.get(0, UUID.class);
            String username = row.get(1, String.class);
            String employeeCode = row.get(2, String.class);
            String fullName = row.get(3, String.class);
            String value = firstNonBlank(employeeCode, username, fullName, userId == null ? null : userId.toString());
            if (!StringUtils.hasText(value)) {
                continue;
            }
            String label = firstNonBlank(
                    formatUserLabel(employeeCode, fullName),
                    fullName,
                    username,
                    value
            );
            unique.putIfAbsent(value.trim().toLowerCase(Locale.ROOT), new AuditTrailUserOptionResponse(label, value));
        }
        return unique.values().stream()
                .sorted(Comparator.comparing(AuditTrailUserOptionResponse::label, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    /**
     * Validates the export's electronic signature synchronously, before the controller commits
     * to a StreamingResponseBody -- once that body starts writing, the 200 response status is
     * already locked in, so a token failure discovered mid-stream can't be surfaced as a proper
     * HTTP error (the client would just see an incomplete "successful" download).
     */
    @Transactional(readOnly = true)
    public void requireValidExportSignature(String signatureToken) {
        UserAccount actor = requireAuditExport();
        if (!StringUtils.hasText(signatureToken)) {
            throw new IllegalArgumentException("Electronic signature is required to export the audit trail");
        }
        var parsedSignature = tokenService.parseSignatureToken(signatureToken)
                .orElseThrow(() -> new org.springframework.security.access.AccessDeniedException("Electronic signature is invalid or expired"));
        if (!parsedSignature.principal().userId().equals(actor.getId())) {
            throw new org.springframework.security.access.AccessDeniedException("Electronic signature must belong to the current user");
        }
    }

    @Transactional
    public void writeExport(
            String search,
            String module,
            String action,
            String user,
            String severity,
            String documentNumber,
            String entityId,
            String status,
            String ipAddress,
            Boolean eSignatureOnly,
            String dateFrom,
            String dateTo,
            String sortBy,
            String sortDirection,
            String reason,
            String signatureToken,
            com.eqms.service.export.TableExcelWriter writer
    ) throws IOException {
        UserAccount actor = requireAuditExport();
        if (!StringUtils.hasText(signatureToken)) {
            throw new IllegalArgumentException("Electronic signature is required to export the audit trail");
        }
        var parsedSignature = tokenService.parseSignatureToken(signatureToken)
                .orElseThrow(() -> new org.springframework.security.access.AccessDeniedException("Electronic signature is invalid or expired"));
        if (!parsedSignature.principal().userId().equals(actor.getId())) {
            throw new org.springframework.security.access.AccessDeniedException("Electronic signature must belong to the current user");
        }
        writer.headers("Audit Number","Timestamp","User","Module","Action","Entity Name","Description","Severity","Entity Label","Object Code","Change Summary","Changes","Reason","IP Address","Device","User Agent","Signature ID","Electronic Signature Applied","Duration (Seconds)");

        final int exportPageSize = 500;
        int pageNumber = 1;
        long exportedCount = 0;
        PageResponse<AuditTrailRecordResponse> result;
        do {
            result = listQuery(search, module, action, user, severity, documentNumber, entityId, status, ipAddress,
                    eSignatureOnly, dateFrom, dateTo, sortBy, sortDirection, pageNumber, exportPageSize);
            for (AuditTrailRecordResponse row : result.data()) {
                writer.row(
                        Objects.toString(row.metadata().get("auditNumber"), ""),
                        row.timestamp(),
                        row.user() == null ? "" : row.user().fullName(),
                        row.module(),
                        row.action(),
                        row.entityName(),
                        row.description(),
                        row.severity(),
                        row.entityLabel(),
                        row.objectCode(),
                        row.changeSummary(),
                        row.changes() == null ? "" : row.changes().stream()
                                .map(change -> change.field() + ": " + Objects.toString(change.oldValue(), "") + " -> " + Objects.toString(change.newValue(), ""))
                                .collect(java.util.stream.Collectors.joining("\n")),
                        row.reason(),
                        row.ipAddress(),
                        row.device(),
                        row.userAgent(),
                        Objects.toString(row.metadata().get("signatureCode"), ""),
                        Boolean.toString(row.electronicSignatureApplied()),
                        Objects.toString(row.progressDurationSeconds(), "")
                );
                exportedCount++;
            }
            pageNumber++;
        } while (result.pagination().page() < result.pagination().totalPages());

        String exportSummary = "Exported " + exportedCount + " audit trail record(s). " + summarizeExportFilters(
                module, action, user, severity, documentNumber, entityId, status, ipAddress, eSignatureOnly, dateFrom, dateTo);
        electronicSignatureService.createEntitySignature("AuditTrail", AUDIT_TRAIL_SYSTEM_ENTITY_ID, "System Audit Trail", actor, signatureToken, "AUDIT_RECORD_EXPORTED", reason, null, null, exportSummary);
        logAs(
                actor,
                "AUDIT_TRAIL",
                "System Audit Trail",
                AUDIT_TRAIL_SYSTEM_ENTITY_ID,
                "EXPORT",
                null,
                null,
                exportSummary
        );
    }

    @Transactional
    public void log(String entityType, UUID entityId, String actionType, String fromStatus, String toStatus, String comment) {
        log(entityType, null, entityId, actionType, fromStatus, toStatus, comment);
    }

    @Transactional
    public void log(String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment) {
        persistAudit(currentUserService.requireCurrentUser(), entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, null, null, null, null);
    }

    @Transactional
    public void log(String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment, List<AuditTrailChangeResponse> changes) {
        String[] summarized = summarizeChanges(changes);
        persistAudit(currentUserService.requireCurrentUser(), entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, summarized[0], summarized[1], null, changes);
    }

    /**
     * Like {@link #logAs}, and also records the reason the person typed, apart from the system comment. Use it only where the text is
     * really what the user entered (a cancel reason, an activity summary): the Audit Trail shows it as "Why".
     */
    @Transactional
    public void logAsWithUserReason(UserAccount actor, String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus,
            String comment, String userReason, List<AuditTrailChangeResponse> changes, UUID signatureId) {
        UserAccount who = actor != null ? actor : currentUserService.requireCurrentUser();
        String[] summarized = summarizeChanges(changes);
        persistAudit(who, entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, summarized[0], summarized[1], signatureId, changes, userReason);
    }

    @Transactional
    public void logAs(UserAccount actor, String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment) {
        if (actor == null) {
            logSafely(entityType, entityName, entityId, actionType, fromStatus, toStatus, comment);
            return;
        }
        persistAudit(actor, entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, null, null, null, null);
    }

    @Transactional
    public void logAs(UserAccount actor, String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment, List<AuditTrailChangeResponse> changes) {
        if (actor == null) {
            logSafely(entityType, entityName, entityId, actionType, fromStatus, toStatus, comment);
            return;
        }
        String[] summarized = summarizeChanges(changes);
        persistAudit(actor, entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, summarized[0], summarized[1], null, changes);
    }

    public void logAs(
            UserAccount actor,
            String entityType,
            String entityName,
            UUID entityId,
            String actionType,
            String fromStatus,
            String toStatus,
            String comment,
            List<AuditTrailChangeResponse> changes,
            UUID signatureId
    ) {
        if (actor == null) {
            logSafely(entityType, entityName, entityId, actionType, fromStatus, toStatus, comment);
            return;
        }
        String[] summarized = summarizeChanges(changes);
        persistAudit(actor, entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, summarized[0], summarized[1], signatureId, changes);
    }

    /**
     * Records an action performed through a controlled external link when no
     * EQMS account is authenticated.  The recipient identifier is captured as
     * an immutable actor snapshot; it is intentionally not resolved to an
     * internal user account later, so the audit trail remains truthful even if
     * that person is subsequently invited into EQMS.
     */
    @Transactional
    public void logExternal(
            String externalIdentifier,
            String entityType,
            String entityName,
            UUID entityId,
            String actionType,
            String fromStatus,
            String toStatus,
            String comment
    ) {
        persistWithoutAccount(externalIdentifier, "External recipient", entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, null);
    }

    /**
     * Records something the system did by itself (a background worker finished or failed a job), in the same transaction as the change it records.
     * The actor is the system and no user account is involved (REPORT-RUN-AUDIT-2026-11-16).
     */
    @Transactional
    public void logSystem(String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment) {
        persistWithoutAccount("System", "System", entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, null);
    }

    /** As {@link #logSystem}, with the old and new value of what the system changed. */
    @Transactional
    public void logSystem(String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment,
            List<AuditTrailChangeResponse> changes) {
        persistWithoutAccount("System", "System", entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, changes);
    }

    private void persistWithoutAccount(String externalIdentifier, String roleName, String entityType, String entityName, UUID entityId,
            String actionType, String fromStatus, String toStatus, String comment, List<AuditTrailChangeResponse> changes) {
        comment = DateTimeFormatUtils.normalizeText(comment);
        RequestSnapshot requestSnapshot = resolveRequestSnapshot();
        AuditEntitySnapshot entitySnapshot = buildEntitySnapshot(entityType, entityId, entityName);
        Instant now = Instant.now();
        String actor = StringUtils.hasText(externalIdentifier) ? externalIdentifier.trim() : "External recipient";
        AuditLog log = new AuditLog();
        log.setEventTime(now);
        log.setCreatedAt(now);
        log.setUpdatedAt(now);
        log.setEntityType(clampColumn(canonicalEntityTypeForStorage(entityType), 40));
        log.setEntityName(clampColumn(StringUtils.hasText(entityName) ? entityName : entitySnapshot.entityName(), 255));
        log.setEntityId(entityId);
        log.setActionType(clampColumn(actionType, 50));
        log.setAction(clampColumn(actionType, 80));
        log.setFromStatus(clampColumn(fromStatus, 40));
        log.setToStatus(clampColumn(toStatus, 40));
        log.setComment(comment);
        log.setReason(comment);
        log.setIpAddress(clampColumn(requestSnapshot.ipAddress(), 80));
        log.setUserAgent(clampColumn(requestSnapshot.userAgent(), 512));
        log.setDeviceBrowser(clampColumn(requestSnapshot.deviceBrowser(), 80));
        log.setDeviceModel(clampColumn(requestSnapshot.deviceModel(), 120));
        log.setDevicePlatform(clampColumn(requestSnapshot.devicePlatform(), 80));
        log.setDevicePlatformVersion(clampColumn(requestSnapshot.devicePlatformVersion(), 40));
        log.setDeviceName(clampColumn(requestSnapshot.deviceName(), 255));
        log.setProcessingDurationSeconds(resolveRequestDurationSeconds());
        log.setUsername(clampColumn(actor, 120));
        log.setUserFullName(clampColumn(actor, 255));
        log.setRoleName(roleName);
        log.setEntityCode(clampColumn(entitySnapshot.entityCode(), 255));
        log.setDocumentNumber(clampColumn(entitySnapshot.documentNumber(), 80));
        log.setRevisionNumber(clampColumn(entitySnapshot.revisionNumber(), 40));
        log.setEntityStatus(clampColumn(entitySnapshot.entityStatus(), 80));
        persistChanges(log, changes, fromStatus, toStatus);
        auditLogRepository.save(log);
    }

    private void persistAudit(
            UserAccount actor,
            String entityType,
            String entityName,
            UUID entityId,
            String actionType,
            String fromStatus,
            String toStatus,
            String comment,
            String oldValue,
            String newValue,
            UUID signatureId,
            List<AuditTrailChangeResponse> changes
    ) {
        persistAudit(actor, entityType, entityName, entityId, actionType, fromStatus, toStatus, comment, oldValue, newValue, signatureId, changes, null);
    }

    private void persistAudit(
            UserAccount actor,
            String entityType,
            String entityName,
            UUID entityId,
            String actionType,
            String fromStatus,
            String toStatus,
            String comment,
            String oldValue,
            String newValue,
            UUID signatureId,
            List<AuditTrailChangeResponse> changes,
            String userReason
    ) {
        // Two values that are not statuses (a training number, a date, a form number...) are a change of the entry under their own name, not a status change.
        if (!com.eqms.util.AuditStatusValue.arePair(actionType, fromStatus, toStatus)) {
            AuditTrailChangeResponse carried = com.eqms.util.AuditStatusValue.asChange(entityType, actionType, fromStatus, toStatus, changes);
            if (carried != null) {
                List<AuditTrailChangeResponse> withCarried = new ArrayList<>();
                withCarried.add(carried);
                if (changes != null) withCarried.addAll(changes);
                changes = withCarried;
            }
            fromStatus = null;
            toStatus = null;
        }
        // A date or time written in the text of the comment is shown in the display format (dd/MM/yyyy), never as ISO.
        comment = DateTimeFormatUtils.normalizeText(comment);
        RequestSnapshot requestSnapshot = resolveRequestSnapshot();
        AuditActorSnapshot actorSnapshot = buildActorSnapshot(actor);
        AuditEntitySnapshot entitySnapshot = buildEntitySnapshot(entityType, entityId, entityName);
        Instant now = Instant.now();
        AuditLog log = new AuditLog();
        log.setEventTime(now);
        log.setCreatedAt(now);
        log.setUpdatedAt(now);
        // Bounded metadata varchar columns (type / action / status / codes / device) are clamped so
        // an over-long value can never abort the audit INSERT -- which for the throwing log()/logAs()
        // variants rolls back the business transaction, and for logSafely() silently drops the row.
        // comment/reason are TEXT (V412) so free text is never truncated.
        log.setEntityType(clampColumn(canonicalEntityTypeForStorage(entityType), 40));
        log.setEntityName(clampColumn(entityName, 255));
        log.setEntityId(entityId);
        log.setActionType(clampColumn(actionType, 50));
        log.setAction(clampColumn(actionType, 80));
        log.setFromStatus(clampColumn(fromStatus, 40));
        log.setToStatus(clampColumn(toStatus, 40));
        log.setComment(comment);
        log.setReason(comment);
        log.setUserReason(StringUtils.hasText(userReason) ? DateTimeFormatUtils.normalizeText(userReason.trim()) : null);
        log.setOldValue(oldValue);
        log.setNewValue(newValue);
        log.setIpAddress(clampColumn(requestSnapshot.ipAddress(), 80));
        log.setUserAgent(clampColumn(requestSnapshot.userAgent(), 512));
        log.setDeviceBrowser(clampColumn(requestSnapshot.deviceBrowser(), 80));
        log.setDeviceModel(clampColumn(requestSnapshot.deviceModel(), 120));
        log.setDevicePlatform(clampColumn(requestSnapshot.devicePlatform(), 80));
        log.setDevicePlatformVersion(clampColumn(requestSnapshot.devicePlatformVersion(), 40));
        log.setDeviceName(clampColumn(requestSnapshot.deviceName(), 255));
        log.setProcessingDurationSeconds(resolveRequestDurationSeconds());
        log.setActedBy(actor);
        log.setUserId(actor.getId());
        log.setUsername(clampColumn(actor.getUsername(), 120));
        log.setUserFullName(clampColumn(actorSnapshot.fullName(), 255));
        log.setEmployeeCode(clampColumn(actorSnapshot.employeeCode(), 80));
        log.setRoleName(clampColumn(actorSnapshot.roleName(), 80));
        log.setPositionName(clampColumn(actorSnapshot.positionName(), 120));
        log.setDepartmentName(clampColumn(actorSnapshot.departmentName(), 120));
        log.setAccessProfileNames(actorSnapshot.accessProfileNames().isEmpty()
                ? null : actorSnapshot.accessProfileNames().toArray(new String[0]));
        log.setSignatureId(signatureId);
        log.setElectronicSignatureApplied(signatureId != null);
        log.setEntityCode(clampColumn(entitySnapshot.entityCode(), 255));
        log.setDocumentNumber(clampColumn(entitySnapshot.documentNumber(), 80));
        log.setRevisionNumber(clampColumn(entitySnapshot.revisionNumber(), 40));
        log.setEntityStatus(clampColumn(entitySnapshot.entityStatus(), 80));
        if (!StringUtils.hasText(log.getEntityName()) && StringUtils.hasText(entitySnapshot.entityName())) {
            log.setEntityName(entitySnapshot.entityName());
        }
        persistChanges(log, changes, fromStatus, toStatus);
        auditLogRepository.save(log);
        publishAuditedAction(actor, entityType, log.getEntityName(), entityId, actionType, comment);
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.context.ApplicationEventPublisher auditEvents;

    /** Tells the notification bridge about the action, to be notified once the surrounding transaction has committed. Never throws. */
    private void publishAuditedAction(UserAccount actor, String entityType, String entityName, UUID entityId, String actionType, String comment) {
        try {
            if (auditEvents != null) {
                auditEvents.publishEvent(new AuditNotificationBridge.AuditedAction(actor, entityType, entityName, entityId, actionType, comment));
            }
        } catch (RuntimeException failure) {
            // an audit row is never lost for the sake of a notification
        }
    }

    public void logSafely(String entityType, String entityName, UUID entityId, String actionType, String fromStatus, String toStatus, String comment) {
        try {
            // With nobody signed in (a background job) the entry is the system's: before, it was refused and so lost.
            if (hasSignedInPrincipal()) log(entityType, entityName, entityId, actionType, fromStatus, toStatus, comment);
            else logSystem(entityType, entityName, entityId, actionType, fromStatus, toStatus, comment);
        } catch (RuntimeException ex) {
            // Best-effort audit logging must not block the primary business transaction, but it must never be silent:
            // before this a failed write left the change with no record and no line in the log (API audit review 2026-11-21).
            org.slf4j.LoggerFactory.getLogger(AuditTrailService.class).error(
                    "A best-effort Audit Trail entry could not be written: {} {} {} ({})", entityType, actionType, entityName, ex.toString(), ex);
        }
    }

    private boolean hasSignedInPrincipal() {
        try {
            currentUserService.requireAuthenticatedPrincipal();
            return true;
        } catch (RuntimeException nobody) {
            return false;
        }
    }

    private void persistChanges(
            AuditLog log,
            List<AuditTrailChangeResponse> changes,
            String fromStatus,
            String toStatus
    ) {
        if (log == null) {
            return;
        }
        List<AuditTrailChangeResponse> normalizedChanges = changes == null ? new ArrayList<>() : new ArrayList<>(changes);
        // Only synthesise a "Status" change row for a REAL transition (both sides present and
        // different). Otherwise a non-mutating action -- VIEW, LOGIN, DOWNLOAD, PREVIEW, a
        // metadata-only edit -- ended up with a fabricated "Obsoleted -> Obsoleted" /
        // "Not Specified -> Active" row that told an inspector nothing.
        // A real transition is written also beside a reason or a note: before AUDIT-OLD-NEW-2026-12-07 such a list lost the old and the new status.
        // Not when the list already holds an old value: the caller then says itself what changed (some pass a role or a date as the two statuses).
        if (isRealStatusTransition(fromStatus, toStatus) && normalizedChanges.stream().noneMatch(change -> change != null && change.oldValue() != null)) {
            normalizedChanges.add(0, new AuditTrailChangeResponse("Status", fromStatus, toStatus));
        }
        for (int i = 0; i < normalizedChanges.size(); i++) {
            AuditTrailChangeResponse change = normalizedChanges.get(i);
            if (change == null) {
                continue;
            }
            AuditLogChange entity = new AuditLogChange();
            entity.setAuditLog(log);
            entity.setFieldName(clampColumn(change.field(), 120));
            entity.setOldValue(change.oldValue());
            entity.setNewValue(change.newValue());
            entity.setChangeOrder(i);
            log.getChanges().add(entity);
        }
    }

    private void requireAuditView() {
        UserAccount actor = currentUserService.requireCurrentUser();
        if (!permissionEvaluationService.hasAnyPermission(
                actor, AUDIT_VIEW_PERMISSION, "audittrail.module.view", "VIEW_AUDIT_TRAIL")) {
            throw new AccessDeniedException("Audit trail view permission required");
        }
    }

    private void requireScopedEntityView(String module, String entityId) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UUID id;
        try {
            id = UUID.fromString(entityId.trim());
        } catch (IllegalArgumentException ex) {
            throw new AccessDeniedException("Invalid audit entity reference");
        }
        if ("DOCUMENT".equalsIgnoreCase(module)) {
            DocumentRecord document = documentRecordRepository.findById(id)
                    .orElseThrow(() -> new AccessDeniedException("Document audit access denied"));
            documentAuthorizationServiceProvider.getObject().requireCanViewDocument(actor, document);
            return;
        }
        DocumentRevisionRecord revision = documentRevisionRepository.findById(id)
                .orElseThrow(() -> new AccessDeniedException("Revision audit access denied"));
        documentAuthorizationServiceProvider.getObject().requireCanViewRevision(actor, revision);
    }

    private UserAccount requireAuditExport() {
        requireAuditView();
        UserAccount actor = currentUserService.requireCurrentUser();
        if (!permissionEvaluationService.hasAnyPermission(
                actor, AUDIT_EXPORT_PERMISSION, "EXPORT_AUDIT_TRAIL")) {
            throw new AccessDeniedException("Audit trail export permission required");
        }
        return actor;
    }

    private String summarizeExportFilters(
            String module, String action, String user, String severity, String documentNumber,
            String entityId, String status, String ipAddress, Boolean eSignatureOnly,
            String dateFrom, String dateTo
    ) {
        List<String> filters = new ArrayList<>();
        addExportFilter(filters, "module", module == null ? null : module.replaceFirst("^" + MENU_MODULE_PREFIX, ""));
        addExportFilter(filters, "action", action);
        addExportFilter(filters, "user", user);
        addExportFilter(filters, "severity", severity);
        addExportFilter(filters, "document", documentNumber);
        addExportFilter(filters, "entityId", entityId);
        addExportFilter(filters, "status", status);
        addExportFilter(filters, "ipAddress", ipAddress);
        if (eSignatureOnly != null) filters.add("eSignatureOnly=" + eSignatureOnly);
        addExportFilter(filters, "dateFrom", dateFrom);
        addExportFilter(filters, "dateTo", dateTo);
        return filters.isEmpty() ? "Filters: none." : "Filters: " + String.join(", ", filters) + ".";
    }

    private void addExportFilter(List<String> filters, String name, String value) {
        if (StringUtils.hasText(value) && !"All".equalsIgnoreCase(value.trim())) {
            filters.add(name + "=" + value.trim());
        }
    }

    private String[] summarizeChanges(List<AuditTrailChangeResponse> changes) {
        if (changes == null || changes.isEmpty()) {
            return new String[] { null, null };
        }
        String oldValue = changes.stream()
                .filter(change -> change != null && StringUtils.hasText(change.field()))
                .map(change -> humanizeField(change.field()) + ": " + defaultValue(change.oldValue()))
                .collect(Collectors.joining(" | "));
        String newValue = changes.stream()
                .filter(change -> change != null && StringUtils.hasText(change.field()))
                .map(change -> humanizeField(change.field()) + ": " + defaultValue(change.newValue()))
                .collect(Collectors.joining(" | "));
        return new String[] {
                StringUtils.hasText(oldValue) ? oldValue : null,
                StringUtils.hasText(newValue) ? newValue : null
        };
    }

    private String resolveReason(AuditLog log, String normalizedDescription) {
        if (log == null) {
            return normalizedDescription;
        }
        if (StringUtils.hasText(log.getReason())) {
            return log.getReason();
        }
        if (StringUtils.hasText(log.getComment())) {
            return log.getComment();
        }
        return normalizedDescription;
    }

    /**
     * Per-request resolution cache for a page of audit rows. {@link #toResponse(AuditLog)} otherwise
     * re-runs {@code buildEntitySnapshot} (a findById) for every row of the same entity, a findById
     * per row for the actor, and a {@code audit_log_changes} query per row -- ~3x N extra queries
     * per page. Populated by {@link #mapRows(List)}; consulted by the cached wrappers below.
     */
    private static final class AuditResolveCache {
        final Map<String, AuditEntitySnapshot> entitySnapshots = new HashMap<>();
        final Map<String, AuditActorSnapshot> actorSnapshots = new HashMap<>();
        final Map<UUID, List<AuditTrailChangeResponse>> changesByLog = new HashMap<>();
        boolean changesPreloaded;
        Map<UUID, String> numbers = Map.of();
        Map<UUID, String> signatureNumbers = Map.of();
    }

    private final ThreadLocal<AuditResolveCache> resolveCache = new ThreadLocal<>();

    /** Maps a whole page/list of audit rows with one batched changes query and memoised lookups. */
    private List<AuditTrailRecordResponse> mapRows(List<AuditLog> logs) {
        if (logs == null || logs.isEmpty()) {
            return List.of();
        }
        AuditResolveCache cache = new AuditResolveCache();
        List<UUID> ids = logs.stream().map(AuditLog::getId).filter(Objects::nonNull).toList();
        if (!ids.isEmpty()) {
            for (UUID id : ids) {
                cache.changesByLog.put(id, new ArrayList<>());
            }
            for (AuditLogChange change : auditLogChangeRepository
                    .findAllByAuditLogIdInOrderByAuditLogIdAscChangeOrderAscCreatedAtAsc(ids)) {
                UUID logId = change.getAuditLog() == null ? null : change.getAuditLog().getId();
                if (logId != null) {
                    cache.changesByLog.computeIfAbsent(logId, k -> new ArrayList<>()).add(toDisplayChange(change));
                }
            }
            cache.changesPreloaded = true;
            cache.numbers = references.numbers(ids);
            cache.signatureNumbers = references.signatureNumbers(logs.stream().map(AuditLog::getSignatureId).filter(Objects::nonNull).toList());
        }
        resolveCache.set(cache);
        try {
            return logs.stream().map(this::toResponse).toList();
        } finally {
            resolveCache.remove();
        }
    }

    /** A record whose entity could not be named falls back to its type as the server keeps it (TRAINING_ASSESSMENT): shown as words. */
    private static String plainName(String value) {
        // only a code with an underscore (TRAINING_ASSESSMENT); a name in capitals (QUALITY, a document written in capitals) stays as the user wrote it
        return value.contains("_") && com.eqms.util.DisplayLabels.isMachineValue(value) ? com.eqms.util.DisplayLabels.humanize(value) : value;
    }

    /** The name a person reads. A name that is only an identifier is replaced by the number or file name it stands for, or by nothing (AUDIT-NUMBER-2026-12-14). */
    private String shownName(AuditLog log, String recorded) {
        String name = com.eqms.util.AuditObjectCatalog.clean(recorded);
        if (name != null) return plainName(name);
        String type = stripEntityTypeKey(log.getEntityType());
        if ("REPORTSCHEDULE".equals(type)) return com.eqms.util.AuditObjectCatalog.clean(references.reportScheduleNumber(log.getEntityId()));
        if ("REPORTARTIFACT".equals(type)) return com.eqms.util.AuditObjectCatalog.clean(references.reportFileName(log.getEntityId()));
        return null;
    }

    private String shownLabel(AuditLog log, String recorded) {
        String name = shownName(log, recorded);
        return name != null ? name : com.eqms.util.AuditObjectCatalog.typeLabel(log.getEntityType(), log.getActionType());
    }

    /** The Object Code: the number or name of the record; a sign-in is told apart by who signed in and when. Null when nothing readable is left. */
    private String shownObjectCode(AuditLog log, AuditEntitySnapshot snapshot) {
        String code = com.eqms.util.AuditObjectCatalog.objectCode(log.getEntityType(), snapshot.documentNumber(), snapshot.revisionNumber(),
                snapshot.entityCode(), snapshot.entityName(), log.getComment());
        if (code != null) return code;
        String type = stripEntityTypeKey(log.getEntityType());
        String when = formatInstant(log.getEventTime() == null ? log.getCreatedAt() : log.getEventTime());
        if ("SESSION".equals(type) && StringUtils.hasText(log.getUsername())) return log.getUsername() + " · " + when;
        String name = shownName(log, snapshot.entityName());
        if (name != null) return name;
        return "BACKUPALERT".equals(type) ? com.eqms.util.AuditObjectCatalog.typeLabel(log.getEntityType(), log.getActionType()) + " · " + when : null;
    }

    /** Old rows of a few actions hold a person's identifier where a status belongs. */
    private String shownStatus(String entityType, String value) {
        return isIdentifier(value) ? personOrDash(value) : AuditStatusWords.display(entityType, value);
    }

    /** An identifier kept as a status is no status: the change row says it, by name. */
    private static String statusColumn(String entityType, String value) {
        return isIdentifier(value) ? null : AuditStatusWords.display(entityType, value);
    }

    private static boolean isIdentifier(String value) {
        if (value == null || value.length() < 36) return false;
        try {
            return UUID.fromString(value.trim()).toString().equalsIgnoreCase(value.trim());
        } catch (IllegalArgumentException notOne) {
            return false;
        }
    }

    private String personOrDash(String identifier) {
        String name = references.personName(UUID.fromString(identifier.trim()));
        return name == null ? "—" : name;
    }

    private String auditNumber(AuditLog log) {
        AuditResolveCache cache = resolveCache.get();
        if (log.getId() == null) return null;
        return cache != null && cache.changesPreloaded ? cache.numbers.get(log.getId()) : references.numbers(List.of(log.getId())).get(log.getId());
    }

    private String signatureNumber(AuditLog log) {
        AuditResolveCache cache = resolveCache.get();
        if (log.getSignatureId() == null) return null;
        return cache != null && cache.changesPreloaded
                ? cache.signatureNumbers.get(log.getSignatureId())
                : references.signatureNumbers(List.of(log.getSignatureId())).get(log.getSignatureId());
    }

    private AuditTrailRecordResponse toResponse(AuditLog log) {
        AuditActorSnapshot actorSnapshot = resolveActorSnapshot(log);
        String module = mapModule(log.getEntityType());
        String action = mapAction(log.getActionType());
        List<AuditTrailChangeResponse> changes = loadChanges(log);
        AuditEntitySnapshot entitySnapshot = resolveEntitySnapshot(log, module);
        String entityLabel = shownLabel(log, entitySnapshot.entityLabel());
        String objectCode = shownObjectCode(log, entitySnapshot);
        String changeSummary = com.eqms.util.DisplayLabels.prose(com.eqms.util.AuditDisplayText.hideIds(buildChangeSummary(log, changes)));
        String normalizedDescription = com.eqms.util.DisplayLabels.prose(com.eqms.util.AuditDisplayText.hideIds(buildDescription(log, action, entityLabel, changeSummary)));
        String resolvedReason = com.eqms.util.AuditDisplayText.hideIds(resolveReason(log, normalizedDescription));

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("entityType", log.getEntityType());
        metadata.put("entityName", shownName(log, log.getEntityName()));
        metadata.put("entityLabel", entityLabel);
        metadata.put("objectCode", objectCode);
        metadata.put("documentNumber", com.eqms.util.AuditObjectCatalog.clean(entitySnapshot.documentNumber()));
        metadata.put("revisionNumber", entitySnapshot.revisionNumber());
        metadata.put("entityStatus", entitySnapshot.entityStatus());
        metadata.put("actionType", log.getActionType());
        metadata.put("fromStatus", statusColumn(log.getEntityType(), log.getFromStatus()));
        metadata.put("toStatus", statusColumn(log.getEntityType(), log.getToStatus()));
        metadata.put("reason", resolvedReason);
        metadata.put("comment", com.eqms.util.AuditDisplayText.hideIds(log.getComment()));
        metadata.put("oldValue", com.eqms.util.AuditDisplayText.hideIds(log.getOldValue()));
        metadata.put("newValue", com.eqms.util.AuditDisplayText.hideIds(log.getNewValue()));
        metadata.put("changeSummary", changeSummary);
        metadata.put("userId", log.getUserId() == null ? null : log.getUserId().toString());
        metadata.put("username", log.getUsername());
        metadata.put("signatureId", log.getSignatureId() == null ? null : log.getSignatureId().toString());
        metadata.put("electronicSignatureApplied", log.isElectronicSignatureApplied());
        metadata.put("eventTime", formatInstant(log.getEventTime()));
        metadata.put("progressDurationSeconds", log.getProcessingDurationSeconds());
        metadata.put("menuModule", com.eqms.util.AuditMenuModule.forEntityType(log.getEntityType()));
        putShownColumns(metadata, log, entitySnapshot);
        metadata.put("userReason", com.eqms.util.AuditDisplayText.hideIds(log.getUserReason()));

        return new AuditTrailRecordResponse(
                log.getId() == null ? null : log.getId().toString(),
                formatInstant(log.getEventTime() == null ? log.getCreatedAt() : log.getEventTime()),
                toAuditTrailUserResponse(actorSnapshot),
                module,
                action,
                log.getEntityId() == null ? null : log.getEntityId().toString(),
                shownName(log, entitySnapshot.entityName()),
                entityLabel,
                objectCode,
                normalizedDescription,
                changeSummary,
                changes,
                resolvedReason,
                log.getIpAddress(),
                formatDevice(log),
                log.getUserAgent(),
                log.getSignatureId() == null ? null : log.getSignatureId().toString(),
                log.isElectronicSignatureApplied(),
                severityFor(action),
                log.getProcessingDurationSeconds(),
                metadata
        );
    }

    private AuditTrailDetailResponse toDetailResponse(AuditLog log) {
        AuditActorSnapshot actorSnapshot = resolveActorSnapshot(log);
        String module = mapModule(log.getEntityType());
        String action = mapAction(log.getActionType());
        List<AuditTrailChangeResponse> changes = loadChanges(log);
        AuditEntitySnapshot entitySnapshot = resolveEntitySnapshot(log, module);
        String entityLabel = shownLabel(log, entitySnapshot.entityLabel());
        String objectCode = shownObjectCode(log, entitySnapshot);
        String changeSummary = com.eqms.util.DisplayLabels.prose(com.eqms.util.AuditDisplayText.hideIds(buildChangeSummary(log, changes)));
        String normalizedDescription = com.eqms.util.DisplayLabels.prose(com.eqms.util.AuditDisplayText.hideIds(buildDescription(log, action, entityLabel, changeSummary)));
        String resolvedReason = com.eqms.util.AuditDisplayText.hideIds(resolveReason(log, normalizedDescription));
        Map<String, Object> metadata = buildDetailMetadata(log, entitySnapshot, changeSummary, resolvedReason, module, action);

        return new AuditTrailDetailResponse(
                log.getId() == null ? null : log.getId().toString(),
                formatInstant(log.getEventTime() == null ? log.getCreatedAt() : log.getEventTime()),
                formatInstant(log.getCreatedAt()),
                formatInstant(log.getUpdatedAt()),
                toAuditTrailUserResponse(actorSnapshot),
                log.getUsername(),
                module,
                action,
                log.getActionType(),
                log.getEntityId() == null ? null : log.getEntityId().toString(),
                log.getEntityType(),
                shownName(log, entitySnapshot.entityName()),
                entityLabel,
                objectCode,
                com.eqms.util.AuditObjectCatalog.clean(entitySnapshot.documentNumber()),
                entitySnapshot.revisionNumber(),
                entitySnapshot.entityStatus(),
                normalizedDescription,
                changeSummary,
                changes,
                resolvedReason,
                // Do NOT fall back to the entity's current live status when the stored value is
                // blank -- that fabricated a fake "X -> X" transition for every CREATE-type action
                // (e.g. Controlled Copy REQUEST: fromStatus is genuinely null because the record
                // didn't exist before, but the live entityStatus lookup returned its current status
                // and got used for both sides, rendering as "Ready for Distribution -> Ready for
                // Distribution"). A null fromStatus with a real toStatus means "did not exist yet",
                // not "unknown, assume unchanged" -- the raw stored value is passed through as-is
                // and the frontend renders the null side as "None" for a creation.
                statusColumn(log.getEntityType(), log.getFromStatus()),
                statusColumn(log.getEntityType(), log.getToStatus()),
                com.eqms.util.AuditDisplayText.hideIds(log.getOldValue()),
                com.eqms.util.AuditDisplayText.hideIds(log.getNewValue()),
                log.getIpAddress(),
                formatDevice(log),
                log.getUserAgent(),
                log.getSignatureId() == null ? null : log.getSignatureId().toString(),
                log.isElectronicSignatureApplied(),
                severityFor(action),
                log.getProcessingDurationSeconds(),
                metadata
        );
    }

    /** Who did it: the system on its own, someone outside without an account (named by address), or a user. */
    private static String actorType(AuditLog log) {
        if ("system".equalsIgnoreCase(log.getUsername())) return "SYSTEM";
        return log.getUserId() == null && log.getActedBy() == null ? "EXTERNAL" : "USER";
    }

    private String actorEmail(AuditLog log) {
        UserAccount account = log.getActedBy();
        if (account == null && log.getUserId() != null) {
            account = userAccountRepository.findById(log.getUserId()).orElse(null);
        }
        if (account == null && StringUtils.hasText(log.getUsername())) {
            account = userAccountRepository.findByUsername(log.getUsername()).orElse(null);
        }
        return account == null ? null : account.getEmail();
    }

    private Map<String, Object> buildDetailMetadata(
            AuditLog log,
            AuditEntitySnapshot entitySnapshot,
            String changeSummary,
            String resolvedReason,
            String module,
            String action
    ) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("entityType", log.getEntityType());
        metadata.put("entityName", shownName(log, log.getEntityName()));
        metadata.put("entityLabel", shownLabel(log, entitySnapshot.entityLabel()));
        metadata.put("objectCode", shownObjectCode(log, entitySnapshot));
        metadata.put("documentNumber", com.eqms.util.AuditObjectCatalog.clean(entitySnapshot.documentNumber()));
        metadata.put("revisionNumber", entitySnapshot.revisionNumber());
        metadata.put("entityStatus", entitySnapshot.entityStatus());
        metadata.put("actionType", log.getActionType());
        metadata.put("fromStatus", statusColumn(log.getEntityType(), log.getFromStatus()));
        metadata.put("toStatus", statusColumn(log.getEntityType(), log.getToStatus()));
        metadata.put("reason", resolvedReason);
        metadata.put("comment", com.eqms.util.AuditDisplayText.hideIds(log.getComment()));
        metadata.put("changeSummary", changeSummary);
        metadata.put("userId", log.getUserId() == null ? null : log.getUserId().toString());
        metadata.put("username", log.getUsername());
        metadata.put("signatureId", log.getSignatureId() == null ? null : log.getSignatureId().toString());
        metadata.put("electronicSignatureApplied", log.isElectronicSignatureApplied());
        metadata.put("timestamp", formatInstant(log.getEventTime() == null ? log.getCreatedAt() : log.getEventTime()));
        metadata.put("module", module);
        metadata.put("menuModule", com.eqms.util.AuditMenuModule.forEntityType(log.getEntityType()));
        putShownColumns(metadata, log, entitySnapshot);
        metadata.put("userReason", com.eqms.util.AuditDisplayText.hideIds(log.getUserReason()));
        // The e-mail address of the actor's account as it is now (the log keeps no snapshot of it); empty when the account is gone.
        metadata.put("userEmail", actorEmail(log));
        AuditReferences.Manifestation signature = references.manifestation(log.getSignatureId());
        if (signature != null) {
            metadata.put("signatureMeaning", signature.meaning());
            metadata.put("signatureSignerName", signature.signerName());
            metadata.put("signatureSignedAt", formatInstant(signature.signedAt()));
            metadata.put("signatureReason", com.eqms.util.AuditDisplayText.hideIds(signature.reason()));
        }
        metadata.put("actorType", actorType(log));
        metadata.put("action", action);
        return metadata;
    }

    /**
     * The three columns of the Audit Trail table in words a reviewer can read and search (REPORT-AUDIT-DISPLAY-2026-11-17): what kind of object, which one, and what was done
     * in one word. The stored codes stay in the record and on the detail screen; the full action is the "action" of the detail.
     */
    private void putShownColumns(Map<String, Object> metadata, AuditLog log, AuditEntitySnapshot snapshot) {
        metadata.put("objectTypeLabel", com.eqms.util.AuditObjectCatalog.typeLabel(log.getEntityType(), log.getActionType()));
        metadata.put("objectCodeLabel", shownObjectCode(log, snapshot));
        metadata.put("auditNumber", auditNumber(log));
        metadata.put("signatureCode", signatureNumber(log));
        metadata.put("actionLabel", com.eqms.util.AuditActionVerb.of(log.getActionType()));
    }

    private volatile long distinctLoadedAt;
    private volatile List<String> distinctEntityTypes = List.of();
    private volatile List<String> distinctActionTypes = List.of();

    /** The kinds of record and the action codes in use, read at most once a minute (they are few and change only when a feature writes a new one). */
    private synchronized void loadDistinct() {
        if (System.currentTimeMillis() - distinctLoadedAt < 60_000L && !distinctActionTypes.isEmpty()) return;
        distinctEntityTypes = List.copyOf(auditLogRepository.findDistinctEntityTypes());
        distinctActionTypes = List.copyOf(auditLogRepository.findDistinctActionTypes());
        distinctLoadedAt = System.currentTimeMillis();
    }
    private List<String> distinctEntityTypes() { loadDistinct(); return distinctEntityTypes; }
    private List<String> distinctActionTypes() { loadDistinct(); return distinctActionTypes; }

    private static final String MENU_MODULE_PREFIX = "menu:";

    /** The kinds of record the Module column shows under this menu name (AuditMenuModule). A name with no record selects nothing. */
    private Predicate menuModulePredicate(jakarta.persistence.criteria.CriteriaBuilder builder, jakarta.persistence.criteria.Root<AuditLog> root, String menuModule) {
        List<String> types = distinctEntityTypes().stream().filter(type -> com.eqms.util.AuditMenuModule.forEntityType(type).equals(menuModule)).toList();
        Predicate named = types.isEmpty() ? builder.disjunction() : root.get("entityType").in(types);
        return com.eqms.util.AuditMenuModule.OTHER.equals(menuModule) ? builder.or(named, builder.isNull(root.get("entityType"))) : named;
    }

    private String buildDescription(AuditLog log, String action, String entityLabel, String changeSummary) {
        StringBuilder builder = new StringBuilder();
        builder.append(action);
        if (StringUtils.hasText(entityLabel)) {
            builder.append(" ").append(entityLabel);
        }
        if (StringUtils.hasText(changeSummary) && !"-".equals(changeSummary)) {
            builder.append(". ").append(changeSummary);
        } else if (StringUtils.hasText(log.getComment())) {
            builder.append(". ").append(abbreviate(log.getComment(), 180));
        }
        return builder.toString();
    }

    private AuditTrailUserResponse toAuditTrailUserResponse(AuditActorSnapshot snapshot) {
        if (snapshot == null) {
            return null;
        }
        if (!StringUtils.hasText(snapshot.id())
                && !StringUtils.hasText(snapshot.fullName())
                && !StringUtils.hasText(snapshot.employeeCode())
                && !StringUtils.hasText(snapshot.roleName())
                && !StringUtils.hasText(snapshot.positionName())
                && !StringUtils.hasText(snapshot.departmentName())) {
            return null;
        }
        return new AuditTrailUserResponse(
                snapshot.id(),
                snapshot.fullName(),
                snapshot.employeeCode(),
                snapshot.roleName(),
                snapshot.positionName(),
                snapshot.departmentName(),
                snapshot.avatar(),
                snapshot.accessProfileNames()
        );
    }

    private List<String> accessProfileNamesOf(UserAccount actor) {
        if (actor == null || actor.getId() == null) {
            return List.of();
        }
        return userAccessProfileRepository.findByUserId(actor.getId()).stream()
                .map(com.eqms.entity.UserAccessProfile::getAccessProfile)
                .filter(java.util.Objects::nonNull)
                .map(com.eqms.entity.RoleDefinition::getName)
                .filter(StringUtils::hasText)
                .toList();
    }

    private AuditActorSnapshot buildActorSnapshot(UserAccount actor) {
        if (actor == null) {
            return new AuditActorSnapshot(null, null, null, null, null, null, null, null, List.of());
        }
        return new AuditActorSnapshot(
                actor.getId() == null ? null : actor.getId().toString(),
                actor.getUsername(),
                actor.getFullName(),
                actor.getEmployeeCode(),
                actor.getRoleName(),
                actor.getPosition(),
                actor.getDepartment(),
                actor.getAvatar(),
                accessProfileNamesOf(actor)
        );
    }

    private AuditActorSnapshot resolveActorSnapshot(AuditLog log) {
        if (log == null) {
            return new AuditActorSnapshot(null, null, null, null, null, null, null, null, List.of());
        }
        // Per-row stored snapshot is always used as-is (audit fidelity: each row shows the actor's
        // attributes as recorded then). Only the LIVE user lookup below is memoised per user, since
        // that is identical for every row of the same actor and is the actual findById cost.
        AuditActorSnapshot storedSnapshot = new AuditActorSnapshot(
                log.getUserId() == null ? null : log.getUserId().toString(),
                log.getUsername(),
                log.getUserFullName(),
                log.getEmployeeCode(),
                log.getRoleName(),
                log.getPositionName(),
                log.getDepartmentName(),
                null,
                log.getAccessProfileNames() == null ? List.of() : java.util.Arrays.asList(log.getAccessProfileNames())
        );
        AuditResolveCache cache = resolveCache.get();
        String cacheKey = log.getUserId() != null ? "id:" + log.getUserId()
                : StringUtils.hasText(log.getUsername()) ? "un:" + log.getUsername().toLowerCase(Locale.ROOT)
                : null;
        AuditActorSnapshot currentSnapshot = null;
        boolean cached = false;
        if (cache != null && cacheKey != null && cache.actorSnapshots.containsKey(cacheKey)) {
            currentSnapshot = cache.actorSnapshots.get(cacheKey); // may be null (no live account)
            cached = true;
        }
        if (!cached) {
            UserAccount currentUser = log.getActedBy();
            if (currentUser == null && log.getUserId() != null) {
                currentUser = userAccountRepository.findById(log.getUserId()).orElse(null);
            }
            if (currentUser == null && StringUtils.hasText(log.getUsername())) {
                currentUser = userAccountRepository.findByUsername(log.getUsername()).orElse(null);
            }
            currentSnapshot = currentUser == null ? null : buildActorSnapshot(currentUser);
            if (cache != null && cacheKey != null) {
                cache.actorSnapshots.put(cacheKey, currentSnapshot);
            }
        }
        if (currentSnapshot == null) {
            return storedSnapshot;
        }
        return new AuditActorSnapshot(
                firstNonBlank(storedSnapshot.id(), currentSnapshot.id()),
                firstNonBlank(storedSnapshot.username(), currentSnapshot.username()),
                firstNonBlank(storedSnapshot.fullName(), currentSnapshot.fullName()),
                firstNonBlank(storedSnapshot.employeeCode(), currentSnapshot.employeeCode()),
                firstNonBlank(storedSnapshot.roleName(), currentSnapshot.roleName()),
                firstNonBlank(storedSnapshot.positionName(), currentSnapshot.positionName()),
                firstNonBlank(storedSnapshot.departmentName(), currentSnapshot.departmentName()),
                currentSnapshot.avatar(),
                storedSnapshot.accessProfileNames().isEmpty() ? currentSnapshot.accessProfileNames() : storedSnapshot.accessProfileNames()
        );
    }

    private AuditEntitySnapshot buildEntitySnapshot(String entityType, UUID entityId, String fallbackEntityName) {
        // Memoise the findById-backed lookups within one page/list render: every row of the same
        // entity resolves to the same snapshot. Keyed by canonical type + id; the per-row
        // fallbackEntityName only matters when the entity no longer exists, so cache hits are safe.
        AuditResolveCache cache = resolveCache.get();
        if (cache == null || entityId == null) {
            return buildEntitySnapshotUncached(entityType, entityId, fallbackEntityName);
        }
        String key = canonicalEntityTypeKey(entityType) + "|" + entityId;
        AuditEntitySnapshot hit = cache.entitySnapshots.get(key);
        if (hit != null) {
            return hit;
        }
        AuditEntitySnapshot resolved = buildEntitySnapshotUncached(entityType, entityId, fallbackEntityName);
        cache.entitySnapshots.put(key, resolved);
        return resolved;
    }

    private AuditEntitySnapshot buildEntitySnapshotUncached(String entityType, UUID entityId, String fallbackEntityName) {
        if (!StringUtils.hasText(entityType) || entityId == null) {
            String fallbackLabel = StringUtils.hasText(fallbackEntityName) ? fallbackEntityName : humanizeField(entityType);
            return new AuditEntitySnapshot(
                    StringUtils.hasText(fallbackEntityName) ? fallbackEntityName : null,
                    fallbackLabel,
                    null,
                    null,
                    null
            );
        }
        // Stripped-canonical key so a drifted spelling (documents / ControlledCopyRecord / ...)
        // still resolves its readable name instead of falling through to the raw UUID.
        String normalizedType = canonicalEntityTypeKey(entityType);
        if ("DOCUMENT".equals(normalizedType)) {
            return documentRecordRepository.findById(entityId)
                    .map(document -> new AuditEntitySnapshot(
                            document.getDocumentName(),
                            document.getDocumentName(),
                            document.getDocumentNumber(),
                            document.getDocumentNumber(),
                            document.getStatus() == null ? null : document.getStatus().getCode()
                    ))
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        // the files of a revision (its published PDF, its review snapshot, its source) are named by the revision they belong to: their identifier is the revision's
        if ("REVISION".equals(normalizedType) || "PUBLISHEDPDF".equals(normalizedType) || "REVIEWSNAPSHOT".equals(normalizedType) || "SOURCEDOCX".equals(normalizedType)) {
            return documentRevisionRepository.findById(entityId)
                    .map(revision -> new AuditEntitySnapshot(
                            revision.getRevisionName(),
                            revision.getRevisionName(),
                            buildRevisionObjectCode(revision),
                            revision.getDocumentNumber(),
                            revision.getStatus() == null ? null : revision.getStatus().getCode(),
                            revision.getRevisionNumber()
                    ))
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        if ("USER".equals(normalizedType)) {
            return userAccountRepository.findById(entityId)
                    .map(user -> new AuditEntitySnapshot(
                            user.getFullName(),
                            user.getFullName(),
                            StringUtils.hasText(user.getEmployeeCode()) ? user.getEmployeeCode() : user.getUsername(),
                            null,
                            user.getStatus() == null ? null : user.getStatus().name()
                    ))
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        // Without a case here, "Object Code" fell all the way back to the raw entity UUID
        // (resolveEntitySnapshot's last-resort fallback) for every Controlled Copy audit entry --
        // the one identifier a reviewer can actually recognize (the copy number, e.g.
        // CC.SOP.0007.003) was right there on the record but never looked up.
        if ("CONTROLLEDCOPY".equals(normalizedType)) {
            return controlledCopyRepository.findById(entityId)
                    .map(copy -> new AuditEntitySnapshot(
                            StringUtils.hasText(copy.getControlledCopyNumber()) ? copy.getControlledCopyNumber() : fallbackEntityName,
                            StringUtils.hasText(copy.getControlledCopyNumber()) ? copy.getControlledCopyNumber() : fallbackEntityName,
                            copy.getControlledCopyNumber(),
                            copy.getDocumentNumber(),
                            copy.getStatusCode(),
                            copy.getRevisionNumber()
                    ))
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        if ("CONTROLLEDCOPYDISTRIBUTIONBATCH".equals(normalizedType)) {
            return controlledCopyDistributionBatchRepository.findById(entityId)
                    .map(batch -> new AuditEntitySnapshot(
                            StringUtils.hasText(batch.getBatchNumber()) ? batch.getBatchNumber() : fallbackEntityName,
                            StringUtils.hasText(batch.getBatchNumber()) ? batch.getBatchNumber() : fallbackEntityName,
                            batch.getBatchNumber(),
                            batch.getDocumentNumber(),
                            batch.getStatusCode(),
                            batch.getRevisionNumber()
                    ))
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        // Without a case here, every expiry rule (Global Default, per-document-type, per-department,
        // per-combination) fell back to the same generic "Controlled Copy Expiry Rule" name/code --
        // impossible to tell WHICH rule an entry was about once more than one exists.
        if ("CONTROLLEDCOPYEXPIRYLIMIT".equals(normalizedType)) {
            return controlledCopyExpiryLimitRepository.findById(entityId)
                    .map(limit -> {
                        String scope = describeExpiryLimitScope(limit);
                        return new AuditEntitySnapshot(scope, scope, scope, null, null);
                    })
                    .orElseGet(() -> fallbackEntitySnapshot(entityType, entityId, fallbackEntityName));
        }
        return fallbackEntitySnapshot(entityType, entityId, fallbackEntityName);
    }

    private String describeExpiryLimitScope(com.eqms.entity.ControlledCopyExpiryLimit limit) {
        boolean hasType = limit.getDocumentType() != null;
        boolean hasDept = limit.getDepartment() != null;
        if (!hasType && !hasDept) {
            return "Global Default";
        }
        if (hasType && hasDept) {
            return limit.getDocumentType().getName() + " / " + limit.getDepartment().getName();
        }
        if (hasType) {
            return limit.getDocumentType().getName() + " (Any Department)";
        }
        return limit.getDepartment().getName() + " (Any Document Type)";
    }

    private AuditEntitySnapshot resolveEntitySnapshot(AuditLog log, String module) {
        AuditEntitySnapshot resolved = buildEntitySnapshot(log.getEntityType(), log.getEntityId(), log.getEntityName());
        String entityName = StringUtils.hasText(log.getEntityName()) ? log.getEntityName() : resolved.entityName();
        String entityLabel = StringUtils.hasText(entityName)
                ? entityName
                : (StringUtils.hasText(log.getEntityName()) ? log.getEntityName() : module);
        String entityCode = firstNonBlank(log.getEntityCode(), resolved.entityCode(), log.getDocumentNumber(), log.getRevisionNumber(), log.getEntityId() == null ? null : log.getEntityId().toString());
        String documentNumber = firstNonBlank(log.getDocumentNumber(), resolved.documentNumber());
        String revisionNumber = firstNonBlank(log.getRevisionNumber(), resolved.revisionNumber());
        String entityStatus = firstNonBlank(log.getEntityStatus(), resolved.entityStatus());
        return new AuditEntitySnapshot(entityName, entityLabel, entityCode, documentNumber, entityStatus, revisionNumber);
    }

    private AuditEntitySnapshot fallbackEntitySnapshot(String entityType, UUID entityId, String fallbackEntityName) {
        String entityName = StringUtils.hasText(fallbackEntityName) ? fallbackEntityName : null;
        String entityLabel = entityName != null ? entityName : humanizeField(entityType);
        // Prefer the human-readable name callers already pass at write time (role/template/rule
        // name, controlled-copy number, etc.) over the raw entity UUID -- for every entity type
        // without its own case in buildEntitySnapshot above (most of Security & Administration:
        // Access Profile, Permission Set, SoD Constraint, Object Access Rule, Workflow Action
        // Policy/Role, Email Template...), "Object Code" used to always be the bare UUID even
        // though the readable name was sitting right there as entityName. Only fall back to the
        // UUID when no name was ever recorded at all.
        String entityCode = entityName != null ? entityName : (entityId == null ? null : entityId.toString());
        return new AuditEntitySnapshot(
                entityName,
                entityLabel,
                entityCode,
                null,
                null
        );
    }

    private String buildRevisionObjectCode(DocumentRevisionRecord revision) {
        if (revision == null) {
            return null;
        }
        if (StringUtils.hasText(revision.getDocumentNumber()) && StringUtils.hasText(revision.getRevisionNumber())) {
            return revision.getDocumentNumber() + " Rev." + revision.getRevisionNumber();
        }
        if (StringUtils.hasText(revision.getDocumentNumber())) {
            return revision.getDocumentNumber();
        }
        return revision.getId() == null ? null : revision.getId().toString();
    }

    private String buildChangeSummary(AuditLog log, List<AuditTrailChangeResponse> changes) {
        if (changes != null && !changes.isEmpty()) {
            return changes.stream()
                    .filter(change -> change != null)
                    .map(change -> humanizeField(change.field()) + ": " + defaultValue(change.oldValue()) + " -> " + defaultValue(change.newValue()))
                    .collect(Collectors.joining("; "));
        }
        if (isRealStatusTransition(AuditStatusWords.display(log.getEntityType(), log.getFromStatus()), AuditStatusWords.display(log.getEntityType(), log.getToStatus()))) {
            return "Status: " + AuditStatusWords.display(log.getEntityType(), log.getFromStatus()) + " -> " + AuditStatusWords.display(log.getEntityType(), log.getToStatus());
        }
        if (StringUtils.hasText(log.getComment())) {
            return abbreviate(log.getComment(), 180);
        }
        return "-";
    }

    private List<AuditTrailChangeResponse> loadChanges(AuditLog log) {
        if (log == null || log.getId() == null) {
            return buildLegacyStatusChanges(log);
        }
        AuditResolveCache cache = resolveCache.get();
        if (cache != null && cache.changesPreloaded) {
            List<AuditTrailChangeResponse> preloaded = cache.changesByLog.get(log.getId());
            if (preloaded != null) {
                return preloaded.isEmpty() ? buildLegacyStatusChanges(log) : preloaded;
            }
        }
        List<AuditLogChange> changeEntities = auditLogChangeRepository.findAllByAuditLogIdOrderByChangeOrderAscCreatedAtAsc(log.getId());
        if (changeEntities == null || changeEntities.isEmpty()) {
            return buildLegacyStatusChanges(log);
        }
        return changeEntities.stream()
                .map(this::toDisplayChange)
                .toList();
    }

    /**
     * Audit storage remains immutable and preserves the original submitted values. The API
     * returns a presentation-safe representation so clients never need to infer that 0/1,
     * null, or a camel-case field name has business meaning.
     */
    private AuditTrailChangeResponse toDisplayChange(AuditLogChange change) {
        String field = change == null ? null : change.getFieldName();
        boolean aPersonAsStatus = change != null && "status".equalsIgnoreCase(field) && (isIdentifier(change.getOldValue()) || isIdentifier(change.getNewValue()));
        return new AuditTrailChangeResponse(
                aPersonAsStatus ? "Approver" : com.eqms.util.AuditDisplayText.hideIds(humanizeField(field)),
                displayAuditValue(field, change == null ? null : change.getOldValue()),
                displayAuditValue(field, change == null ? null : change.getNewValue())
        );
    }

    private String displayAuditValue(String field, String value) {
        if (!StringUtils.hasText(value) || "-".equals(value.trim()) || "null".equalsIgnoreCase(value.trim())
                || "undefined".equalsIgnoreCase(value.trim())) {
            return "Not specified";
        }
        String normalized = value.trim();
        if ("true".equalsIgnoreCase(normalized)) return "Yes";
        if ("false".equalsIgnoreCase(normalized)) return "No";
        if (isBooleanAuditField(field) && "1".equals(normalized)) return "Yes";
        if (isBooleanAuditField(field) && "0".equals(normalized)) return "No";
        if (field != null && field.toLowerCase(Locale.ROOT).matches(".*(status|state).*")) {
            return isIdentifier(normalized) ? personOrDash(normalized) : humanizeField(normalized);
        }
        // a setting that is one of a few named choices (layout, style, mode, severity...) is shown by the words of the choice, not by its code (SPLIT -> Split);
        // a field that holds a NAME (type, kind, position, department...) is never changed: the name is shown as the user wrote it, in capitals too
        if (com.eqms.util.DisplayLabels.isMachineValue(normalized) && (normalized.contains("_")
                || (field != null && field.toLowerCase(Locale.ROOT).matches(".*(layout|style|mode|severity|method|priority|format|align|orientation|scope|channel|size|layer|frequency).*")))) {
            return com.eqms.util.DisplayLabels.humanize(normalized);
        }
        return com.eqms.util.AuditDisplayText.hideIds(normalized);
    }

    private boolean isBooleanAuditField(String field) {
        String normalized = field == null ? "" : field.replaceAll("[^A-Za-z0-9]", "").toLowerCase(Locale.ROOT);
        return normalized.matches(".*(active|enabled|disabled|mandatory|required|locked|visible|archived|deleted|read)$")
                || normalized.matches("^(is|has|can|allow|enable|disable|require|show|hide).*");
    }

    private List<AuditTrailChangeResponse> buildLegacyStatusChanges(AuditLog log) {
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        if (log != null && isRealStatusTransition(shownStatus(log.getEntityType(), log.getFromStatus()), shownStatus(log.getEntityType(), log.getToStatus()))) {
            changes.add(new AuditTrailChangeResponse("status", shownStatus(log.getEntityType(), log.getFromStatus()), shownStatus(log.getEntityType(), log.getToStatus())));
        }
        return changes;
    }

    /** A meaningful status change: both sides present and actually different. */
    private static boolean isRealStatusTransition(String from, String to) {
        return StringUtils.hasText(from) && StringUtils.hasText(to)
                && !from.trim().equalsIgnoreCase(to.trim());
    }

    private String abbreviate(String text, int maxLength) {
        if (!StringUtils.hasText(text) || text.length() <= maxLength) {
            return text;
        }
        return text.substring(0, Math.max(0, maxLength - 1)) + "...";
    }

    /** Hard cap for a bounded varchar column -- returns the value unchanged when it already fits. */
    private static String clampColumn(String value, int maxLength) {
        if (value == null || value.length() <= maxLength) {
            return value;
        }
        return value.substring(0, maxLength);
    }

    private String defaultValue(String value) {
        return StringUtils.hasText(value) ? value : "-";
    }

    private String humanizeField(String value) {
        if (!StringUtils.hasText(value)) {
            return "Field";
        }
        String text = value.trim();
        // A name already written in words ("Reason for Export", "SHA-256", "Row added: SOP.0098 | ...") is shown as it was written; only a machine name
        // (file_size_bytes, fileSizeBytes) is turned into words. Its capitals are never changed.
        boolean machineName = !text.matches(".*\\s.*") && (text.contains("_") || text.matches(".*[a-z][A-Z].*"));
        if (!machineName) {
            String spaced = text.replaceAll("\\s+", " ");
            // one capital word of letters only (REVISION, STATUS) is a machine code, not a name; SHA-256 or SOP.0098 is a name
            if (spaced.matches("[A-Z]+")) return spaced.charAt(0) + spaced.substring(1).toLowerCase(Locale.ROOT);
            return spaced.substring(0, 1).toUpperCase(Locale.ROOT) + spaced.substring(1);
        }
        String normalized = value
                .replace('_', ' ')
                .replaceAll("([a-z])([A-Z])", "$1 $2")
                .replaceAll("\\s+", " ")
                .trim();
        if (normalized.isEmpty()) {
            return "Field";
        }
        return Stream.of(normalized.split(" "))
                .filter(StringUtils::hasText)
                .map(part -> part.substring(0, 1).toUpperCase(Locale.ROOT) + part.substring(1).toLowerCase(Locale.ROOT))
                .collect(Collectors.joining(" "));
    }

    private String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String value : values) {
            if (StringUtils.hasText(value)) {
                return value;
            }
        }
        return null;
    }

    private String formatUserLabel(String employeeCode, String fullName) {
        if (StringUtils.hasText(employeeCode) && StringUtils.hasText(fullName)) {
            return employeeCode + " - " + fullName;
        }
        return firstNonBlank(fullName, employeeCode);
    }

    private Double resolveRequestDurationSeconds() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        if (!(attributes instanceof ServletRequestAttributes servletAttributes)) return null;
        Object startNanos = servletAttributes.getRequest().getAttribute(AuditRequestTimingFilter.REQUEST_START_NANOS_ATTRIBUTE);
        if (!(startNanos instanceof Long start) || start <= 0L) return null;
        double seconds = (System.nanoTime() - start) / 1_000_000_000d;
        return Math.round(Math.max(0d, seconds) * 1_000d) / 1_000d;
    }

    private RequestSnapshot resolveRequestSnapshot() {
        RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
        if (!(attributes instanceof ServletRequestAttributes servletRequestAttributes)) {
            return new RequestSnapshot(null, null, null);
        }
        HttpServletRequest request = servletRequestAttributes.getRequest();
        if (request == null) {
            return new RequestSnapshot(null, null, null);
        }
        return new RequestSnapshot(extractIpAddress(request), extractDeviceSnapshot(request), request.getHeader("User-Agent"));
    }

    private String extractIpAddress(HttpServletRequest request) {
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (StringUtils.hasText(forwardedFor)) {
            return forwardedFor.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (StringUtils.hasText(realIp)) {
            return realIp.trim();
        }
        String remoteAddr = request.getRemoteAddr();
        return StringUtils.hasText(remoteAddr) ? remoteAddr : null;
    }

    private DeviceSnapshot extractDeviceSnapshot(HttpServletRequest request) {
        String userAgent = request.getHeader("User-Agent");
        if (!StringUtils.hasText(userAgent)) {
            return new DeviceSnapshot(null, null, null, null, null);
        }
        String browser = detectBrowser(userAgent);
        String model = cleanHeader(request.getHeader("Sec-CH-UA-Model"));
        String platform = detectPlatform(request, userAgent);
        String platformVersion = cleanHeader(request.getHeader("Sec-CH-UA-Platform-Version"));
        String deviceName = formatDevice(browser, model, platform, platformVersion);
        return new DeviceSnapshot(browser, model, platform, platformVersion, deviceName);
    }

    private String detectBrowser(String userAgent) {
        String lower = userAgent.toLowerCase(Locale.ROOT);
        if (lower.contains("edg/") || lower.contains("edge/")) {
            return "Microsoft Edge";
        }
        if (lower.contains("opr/") || lower.contains("opera")) {
            return "Opera";
        }
        if (lower.contains("chrome/") && !lower.contains("edg/") && !lower.contains("edge/") && !lower.contains("opr/")) {
            return "Google Chrome";
        }
        if (lower.contains("firefox/")) {
            return "Mozilla Firefox";
        }
        if (lower.contains("safari/") && lower.contains("version/") && !lower.contains("chrome/")) {
            return "Safari";
        }
        return null;
    }

    private String detectPlatform(HttpServletRequest request, String userAgent) {
        String platformHeader = request.getHeader("Sec-CH-UA-Platform");
        if (StringUtils.hasText(platformHeader)) {
            return stripQuotes(platformHeader.trim());
        }
        return detectPlatform(userAgent);
    }

    private String detectPlatform(String userAgent) {
        if (!StringUtils.hasText(userAgent)) {
            return null;
        }
        String lower = userAgent.toLowerCase(Locale.ROOT);
        if (lower.contains("iphone")) {
            return "iPhone";
        }
        if (lower.contains("ipad")) {
            return "iPad";
        }
        if (lower.contains("android")) {
            return "Android";
        }
        if (lower.contains("windows")) {
            return "Windows";
        }
        if (lower.contains("mac os x") || lower.contains("macintosh")) {
            return "macOS";
        }
        if (lower.contains("linux")) {
            return "Linux";
        }
        return null;
    }

    private String cleanHeader(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        String trimmed = value.trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            return trimmed.substring(1, trimmed.length() - 1);
        }
        return trimmed;
    }

    private String stripQuotes(String value) {
        if (!StringUtils.hasText(value)) {
            return value;
        }
        String trimmed = value.trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            return trimmed.substring(1, trimmed.length() - 1);
        }
        return trimmed;
    }

    private String formatDevice(AuditLog log) {
        if (log == null) {
            return null;
        }
        if (StringUtils.hasText(log.getDeviceName())) {
            return log.getDeviceName();
        }
        String formatted = formatDevice(
                log.getDeviceBrowser(),
                log.getDeviceModel(),
                log.getDevicePlatform(),
                log.getDevicePlatformVersion()
        );
        if (StringUtils.hasText(formatted)) {
            return formatted;
        }
        if (StringUtils.hasText(log.getUserAgent())) {
            formatted = formatDevice(
                    detectBrowser(log.getUserAgent()),
                    null,
                    detectPlatform(log.getUserAgent()),
                    null
            );
            return StringUtils.hasText(formatted) ? formatted : abbreviate(log.getUserAgent(), 255);
        }
        return null;
    }

    private String formatDevice(String browser, String model, String platform, String platformVersion) {
        if (StringUtils.hasText(browser)) {
            StringBuilder builder = new StringBuilder(browser);
            if (StringUtils.hasText(model)) {
                builder.append(" - ").append(model);
            }
            if (StringUtils.hasText(platform) && StringUtils.hasText(platformVersion)) {
                builder.append(" (").append(platform).append(' ').append(platformVersion).append(")");
            } else if (StringUtils.hasText(platform)) {
                builder.append(" (").append(platform).append(")");
            }
            return builder.toString();
        }
        if (StringUtils.hasText(platform) && StringUtils.hasText(platformVersion)) {
            return platform + " (" + platformVersion + ")";
        }
        if (StringUtils.hasText(platform)) {
            return platform;
        }
        return null;
    }

    private record RequestSnapshot(String ipAddress, DeviceSnapshot deviceSnapshot, String userAgent) {
        String deviceName() {
            return deviceSnapshot == null ? null : deviceSnapshot.deviceName();
        }

        String deviceBrowser() {
            return deviceSnapshot == null ? null : deviceSnapshot.browser();
        }

        String deviceModel() {
            return deviceSnapshot == null ? null : deviceSnapshot.model();
        }

        String devicePlatform() {
            return deviceSnapshot == null ? null : deviceSnapshot.platform();
        }

        String devicePlatformVersion() {
            return deviceSnapshot == null ? null : deviceSnapshot.platformVersion();
        }

        public String userAgent() {
            return userAgent;
        }
    }

    private record DeviceSnapshot(String browser, String model, String platform, String platformVersion, String deviceName) {
    }

    private String mapModule(String entityType) {
        if (!StringUtils.hasText(entityType)) {
            return "System";
        }
        // Switch on the stripped-canonical key so every historical spelling of the same concept
        // ("DOCUMENT"/"documents"/"DocumentRecord", "Controlled Copy"/"ControlledCopyRecord", ...)
        // maps to one display label.
        return switch (canonicalEntityTypeKey(entityType)) {
            case "DOCUMENT" -> "Document";
            case "REVISION" -> "Revision";
            case "USER" -> "User";
            case "ROLE" -> "Role";
            case "PROMPTSPECIFICATION", "PROMPTGENERATIONRUN", "GENERATEDARTIFACT" -> "Prompt";
            case "CAPA" -> "CAPA";
            case "DEVIATION" -> "Deviation";
            case "TRAINING" -> "Training";
            case "CONTROLLEDCOPY" -> "Controlled Copy";
            case "CONTROLLEDCOPYDISTRIBUTIONBATCH" -> "Controlled Copy Distribution Batch";
            case "SETTINGS", "SYSTEMCONFIGURATION", "SYSTEMCONFIGURATIONGENERAL", "SYSTEMCONFIGURATIONNAVIGATIONLABELS", "SYSTEMCONFIGURATIONSECURITY", "SYSTEMCONFIGURATIONNOTIFICATIONS", "SYSTEMCONFIGURATIONINTEGRATIONS", "SYSTEMCONFIGURATIONPREVIEWFILE", "SYSTEMCONFIGURATIONIMAGEWATERMARK", "SYSTEMCONFIGURATIONFEATURES", "SYSTEM" -> "Settings";
            case "SESSION", "AUTH", "AUTHENTICATION" -> "System";
            case "SYSTEMANNOUNCEMENT" -> "System Announcement";
            default -> entityType;
        };
    }

    private String mapAction(String actionType) {
        if (!StringUtils.hasText(actionType)) {
            return "Update";
        }
        String normalized = actionType.trim().toUpperCase(Locale.ROOT);
        return switch (normalized) {
            case "CREATE" -> "Create";
            case "UPDATE" -> "Update";
            case "DELETE" -> "Delete";
            case "REPLACE" -> "Replace";
            case "BUSINESS_UNIT_CREATED" -> "Create Business Unit";
            case "BUSINESS_UNIT_UPDATED" -> "Update Business Unit";
            case "BUSINESS_UNIT_DELETED" -> "Delete Business Unit";
            case "DEPARTMENT_CREATED" -> "Create Department";
            case "DEPARTMENT_UPDATED" -> "Update Department";
            case "DEPARTMENT_DELETED" -> "Delete Department";
            case "POSITION_CREATED" -> "Create Position";
            case "POSITION_UPDATED" -> "Update Position";
            case "POSITION_DELETED" -> "Delete Position";
            case "DOCUMENT_TYPE_CREATED" -> "Create Document Type";
            case "DOCUMENT_TYPE_UPDATED" -> "Update Document Type";
            case "DOCUMENT_TYPE_DELETED" -> "Delete Document Type";
            case "DOCUMENT_SUB_TYPE_CREATED" -> "Create Document Sub-Type";
            case "DOCUMENT_SUB_TYPE_UPDATED" -> "Update Document Sub-Type";
            case "DOCUMENT_SUB_TYPE_DELETED" -> "Delete Document Sub-Type";
            case "STORAGE_LOCATION_CREATED" -> "Create Storage Location";
            case "STORAGE_LOCATION_UPDATED" -> "Update Storage Location";
            case "STORAGE_LOCATION_DELETED" -> "Delete Storage Location";
            case "RETENTION_POLICY_CREATED" -> "Create Retention Policy";
            case "RETENTION_POLICY_UPDATED" -> "Update Retention Policy";
            case "RETENTION_POLICY_DELETED" -> "Delete Retention Policy";
            case "EMAIL_TEMPLATE_CREATED" -> "Create Email Template";
            case "EMAIL_TEMPLATE_UPDATED" -> "Update Email Template";
            case "EMAIL_TEMPLATE_DELETED" -> "Delete Email Template";
            case "EMAIL_TEMPLATE_DUPLICATED" -> "Duplicate Email Template";
            case "EMAIL_TEMPLATE_STATUS_TOGGLED" -> "Toggle Email Template Status";
            case "EMAIL_TEMPLATE_TEST_SENT" -> "Test Send Email Template";
            case "EMAIL_TEMPLATE_PUBLISHED" -> "Publish Email Template";
            case "EMAIL_TEMPLATE_VERSION_RESTORED" -> "Restore Email Template Version";
            case "ALERT_RULE_CHANGED" -> "Change Backup Alert Rule";
            case "ALERT_RECIPIENT_ADDED" -> "Add Backup Alert Recipient";
            case "ALERT_RECIPIENT_REMOVED" -> "Remove Backup Alert Recipient";
            case "ALERT_ACKNOWLEDGED" -> "Acknowledge Backup Alert";
            case "MANUAL_COPY_RECORDED" -> "Record Manual Backup Copy";
            case "STORE_SCRUB_STARTED" -> "Start File Store Check";
            case "DR_TARGET_CHANGED" -> "Change Recovery Targets";
            case "DR_AUTHORITY_CHANGED" -> "Change Disaster Declaration Authority";
            case "DR_KIT_VERIFIED" -> "Verify Rebuild Kit Item";
            case "DR_DECLARED" -> "Declare Disaster";
            case "DR_DECLARATION_CLOSED" -> "Close Disaster Declaration";
            case "SYSTEM_ANNOUNCEMENT_CREATED" -> "Create System Announcement";
            case "SYSTEM_ANNOUNCEMENT_UPDATED" -> "Update System Announcement";
            case "SYSTEM_ANNOUNCEMENT_ENABLED" -> "Enable System Announcement";
            case "SYSTEM_ANNOUNCEMENT_DISABLED" -> "Disable System Announcement";
            case "SYSTEM_ANNOUNCEMENT_DELETED" -> "Delete System Announcement";
            case "SYSTEM_CONFIGURATION_UPDATED" -> "Update System Configuration";
            case "SYSTEM_SECURITY_CONFIGURATION_UPDATED" -> "Update Security Configuration";
            case "USER_CREATED" -> "Create User";
            case "USER_UPDATED" -> "Update User";
            case "USER_DELETED" -> "Delete User";
            case "USER_SUSPENDED" -> "Suspend User";
            case "USER_TERMINATED" -> "Terminate User";
            case "USER_REINSTATED" -> "Reinstate User";
            case "USER_PASSWORD_RESET" -> "Reset Password";
            case "USER_UNLOCKED" -> "Unlock User";
            case "USER_MFA_RESET" -> "Reset MFA";
            case "USER_FORCE_LOGOUT" -> "Force Logout";
            case "USER_ROLE_UPDATED" -> "Update User Role";
            case "USER_EDUCATION_ADDED" -> "Add Education";
            case "USER_EDUCATION_UPDATED" -> "Update Education";
            case "USER_EDUCATION_DELETED" -> "Delete Education";
            case "USER_CERTIFICATION_ADDED" -> "Add Certification";
            case "USER_CERTIFICATION_UPDATED" -> "Update Certification";
            case "USER_CERTIFICATION_DELETED" -> "Delete Certification";
            case "ROLE_CREATED" -> "Create Role";
            case "ROLE_UPDATED" -> "Update Role";
            case "ROLE_DELETED" -> "Delete Role";
            case "ROLE_PERMISSIONS_UPDATED" -> "Update Role Permissions";
            case "DOCUMENT_ADMINISTRATION_UPDATED" -> "Update Document Administration";
            case "PROMPT_SPECIFICATION_CREATED" -> "Create Prompt Specification";
            case "PROMPT_GENERATION_QUEUED" -> "Queue Prompt Generation";
            case "APPROVE_COMPLETE", "APPROVE" -> "Approve";
            case "APPROVE_REJECT", "REJECT" -> "Reject";
            case "REVIEW_COMPLETE", "REVIEW" -> "Review";
            case "PUBLISH" -> "Publish";
            case "ARCHIVE" -> "Archive";
            case "RESTORE" -> "Restore";
            case "LOGIN" -> "Login";
            case "LOGOUT" -> "Logout";
            case "EXPORT" -> "Export";
            case "DOWNLOAD" -> "Download";
            case "VIEW", "OPEN" -> "View";
            case "PREVIEW" -> "Preview";
            case "OPEN_PREVIEW" -> "Open Preview";
            case "OPEN_EDIT_ONLINE" -> "Open Edit Online";
            case "VIEW_PAGE" -> "View Page";
            case "CLOSE_PREVIEW" -> "Close Preview";
            case "UPLOAD", "UPLOAD_FILE", "REVISION_SOURCE_FILE_UPLOADED" -> "Upload";
            case "UPLOAD_TO_OFFICE_ONLINE" -> "Upload to Office Online";
            case "EDIT_ONLINE_SYNCED_BACK_TO_MINIO" -> "Edit Online Synced Back to MinIO";
            case "REVIEW_PDF_GENERATED" -> "Generate";
            case "OPEN_PUBLISHING_WORKSPACE" -> "Open Publishing Workspace";
            case "GENERATE_PUBLISHING_PREVIEW" -> "Generate Publishing Preview";
            case "GENERATE" -> "Generate";
            case "ASSIGN" -> "Assign";
            case "UNASSIGN" -> "Unassign";
            case "ENABLE" -> "Enable";
            case "DISABLE" -> "Disable";
            case "CANCEL" -> "Cancel";
            // the other columns already name the module and the record: the action is the verb alone (owner 2026-12-11)
            case "OBSOLETE", "TRAINING_ASSESSMENT_OBSOLETED" -> "Obsoleted";
            case "REOPEN" -> "Reopened";
            case "SIGNATURE_SUCCESS" -> "E-Signature Success";
            case "SIGNATURE_FAILED" -> "E-Signature Failed";
            case "CHANGE_PERMISSION" -> "Change Permission";
            case "CHANGE_CONFIGURATION" -> "Change System Configuration";
            case "SUBMIT", "SUBMIT_FOR_REVIEW", "SUBMIT_REVIEW" -> "Submit";
            case "FAILED_LOGIN" -> "Failed Login";
            case "REPLACE_FILE" -> "Replace File";
            case "UPDATE_METADATA" -> "Update Metadata";
            case "ADD_WORKING_NOTE" -> "Add Working Note";
            case "DELETE_WORKING_NOTE" -> "Delete Working Note";
            case "DOWNLOAD_EVIDENCE" -> "Download Evidence";
            case "PUBLISH_TO_EFFECTIVE" -> "Publish to Effective";
            // an action no rule names is shown as the words of its code ("training_approver_designated" -> "Training Approver Designated"), never as the code
            // the training actions are shown as the verb alone, the same word as in the list (the module and the record have their own columns)
            default -> normalized.startsWith("TRAINING_") ? com.eqms.util.AuditActionVerb.of(normalized) : com.eqms.util.DisplayLabels.humanize(normalized);
        };
    }

    private String severityFor(String action) {
        if (!StringUtils.hasText(action)) {
            return "Low";
        }
        return switch (action) {
            case "Delete", "Reject", "Disable", "Cancel", "Delete Business Unit", "Delete Department", "Delete Position",
                 "Delete Document Type", "Delete Document Sub-Type", "Delete Storage Location", "Delete Retention Policy",
                 "Delete Email Template", "Delete User", "Delete Role", "Delete Education", "Delete Certification" -> "High";
            case "Approve", "Publish", "Enable", "Create", "Update", "Upload", "Assign", "Review", "Generate",
                 "Open Edit Online", "Upload to Office Online", "Edit Online Synced Back to MinIO", "Edit Online Session Closed",
                 "Open Publishing Workspace", "Generate Publishing Preview", "Publish to Effective",
                 "Create Business Unit", "Update Business Unit",
                 "Create Department", "Update Department",
                 "Create Position", "Update Position",
                 "Create Document Type", "Update Document Type",
                 "Create Document Sub-Type", "Update Document Sub-Type",
                 "Create Storage Location", "Update Storage Location",
                 "Create Retention Policy", "Update Retention Policy",
                 "Create Email Template", "Update Email Template",
                 "Duplicate Email Template", "Toggle Email Template Status", "Test Send Email Template", "Publish Email Template", "Restore Email Template Version",
                 "Update System Configuration", "Update Security Configuration",
                 "Create User", "Update User", "Suspend User", "Terminate User", "Reinstate User", "Reset Password", "Unlock User", "Force Logout", "Update User Role",
                 "Add Education", "Update Education", "Add Certification", "Update Certification",
                 "Create Role", "Update Role", "Update Role Permissions",
                 "Update Document Administration",
                 "Create Prompt Specification", "Queue Prompt Generation",
                 "Online Record Created", "Online Record Submitted", "Online Record Approved", "Online Record Opened for Update", "Online Record Settings Updated", "Online Record Settings Applied",
                 "Online Record Chain Setup Started", "Online Record Chain Configured", "Online Record Chain Activated", "Online Record Signed", "Online Record Pdf Exported" -> "Medium";
            // a person replaced in a signature chain changes who answers for the record
            case "Online Record Signer Replaced", "Online Record Updater Replaced" -> "High";
            case "Online Record Handed Over" -> "Medium";
            // a sent-back or discarded update, or a setup waiting that is thrown away, is a decision against what was done
            case "Online Record Rejected", "Online Record Discarded", "Online Record Settings Discarded" -> "High";
            case "Login", "Logout", "Export", "Download", "Restore", "Unassign", "View", "Open", "Preview", "Open Preview", "View Page", "Close Preview", "Add Working Note", "Delete Working Note", "Download Evidence" -> "Low";
            default -> "Low";
        };
    }

    private boolean matchesSearch(AuditLog record, String search) {
        if (!StringUtils.hasText(search)) {
            return true;
        }
        String value = search.toLowerCase(Locale.ROOT);
        return contains(record.getEntityType(), value)
                || contains(record.getActionType(), value)
                || contains(record.getComment(), value)
                || contains(record.getFromStatus(), value)
                || contains(record.getToStatus(), value)
                || (record.getActedBy() != null && (
                        contains(record.getActedBy().getFullName(), value)
                                || contains(record.getActedBy().getUsername(), value)
                                || contains(record.getActedBy().getEmployeeCode(), value)
                ));
    }

    private static java.util.UUID accountIdOf(String user) {
        if (user == null || !user.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) {
            return null;
        }
        return java.util.UUID.fromString(user);
    }

    private AuditTrailDateRange resolveAuditTrailDateRange(String dateFrom, String dateTo) {
        boolean hasFrom = StringUtils.hasText(dateFrom);
        boolean hasTo = StringUtils.hasText(dateTo);
        if (!hasFrom && !hasTo) {
            LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
            Instant from = today.minusDays(29).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant();
            Instant to = today.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).minusNanos(1).toInstant();
            return new AuditTrailDateRange(from, to);
        }

        Instant from = hasFrom ? parseDateBoundary(dateFrom, false) : null;
        Instant to = hasTo ? parseDateBoundary(dateTo, true) : null;
        return new AuditTrailDateRange(from, to);
    }

    private Instant parseDateBoundary(String value, boolean endOfDay) {
        String trimmed = value.trim();
        try {
            if (trimmed.matches("\\d{2}/\\d{2}/\\d{4} \\d{2}:\\d{2}:\\d{2}")) {
                DateTimeFormatter formatter = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss");
                return LocalDateTime.parse(trimmed, formatter).atZone(DateTimeFormatUtils.ZONE).toInstant();
            }
            if (trimmed.matches("\\d{2}/\\d{2}/\\d{4}")) {
                DateTimeFormatter formatter = DateTimeFormatter.ofPattern("dd/MM/yyyy");
                LocalDate date = LocalDate.parse(trimmed, formatter);
                return date.atTime(endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
                        .atZone(DateTimeFormatUtils.ZONE)
                        .toInstant();
            }
            return Instant.parse(trimmed);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    private boolean contains(String text, String search) {
        return text != null && text.toLowerCase(Locale.ROOT).contains(search);
    }

    private String formatInstant(Instant instant) {
        return instant == null ? null : FORMATTER.format(instant);
    }

    private String csv(String value) {
        if (value == null) {
            return "\"\"";
        }
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    private record AuditActorSnapshot(
            String id,
            String username,
            String fullName,
            String employeeCode,
            String roleName,
            String positionName,
            String departmentName,
            String avatar,
            List<String> accessProfileNames
    ) {
    }

    private record AuditEntitySnapshot(
            String entityName,
            String entityLabel,
            String entityCode,
            String documentNumber,
            String entityStatus,
            String revisionNumber
    ) {
        private AuditEntitySnapshot(String entityName, String entityLabel, String entityCode, String documentNumber, String entityStatus) {
            this(entityName, entityLabel, entityCode, documentNumber, entityStatus, null);
        }
    }

    private record AuditTrailDateRange(Instant from, Instant to) {
    }
}
