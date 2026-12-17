package com.eqms.service;

import com.eqms.auth.CurrentUserService;
import com.eqms.auth.TokenService;
import com.eqms.auth.UnauthorizedException;
import com.eqms.dto.user.*;
import com.eqms.entity.*;
import com.eqms.repository.*;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.util.DateTimeFormatUtils;
import com.eqms.util.PagedList;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.transaction.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class UserManagementService {

    private static final Logger log = LoggerFactory.getLogger(UserManagementService.class);

    /** SUSPEND/TERMINATE cannot target the caller's own account, and cannot be applied to
     * the last remaining Active holder of {@code settings.user.edit} -- see
     * {@link #isSelfTargetingBlocked} / {@link #checkLastActiveAdminGuard}. */
    private static final Set<String> SELF_TARGET_GUARDED_ACTIONS = Set.of("SUSPEND", "TERMINATE");

    /** app_users.role_name is retired as an entitlement source (V280); every create/update sets it
     *  to this fixed marker instead of accepting caller-supplied free text. Preserved as a column
     *  (not dropped) for historical audit-trail compatibility per V280's own stated intent. */
    private static final String SELF_RESET_PASSWORD_MESSAGE = "You cannot reset your own password here. Use Preferences > Security.";
    private static final String LEGACY_ROLE_NAME_MARKER = "ACCESS_PROFILE_MANAGED";

    /** Sentinel value for the "role" list-filter/export param (kept as "role" to avoid an
     *  unrelated URL/query-param contract change) meaning "users with zero Access Profile rows". */
    private static final String ACCESS_PROFILE_FILTER_UNASSIGNED = "UNASSIGNED";

    private static final String ACTION_USER_CREATED = "USER_CREATED";
    private static final String ACTION_USER_UPDATED = "USER_UPDATED";
    private static final String ACTION_USER_SUSPENDED = "USER_SUSPENDED";
    private static final String ACTION_USER_TERMINATED = "USER_TERMINATED";
    private static final String ACTION_USER_REINSTATED = "USER_REINSTATED";
    private static final String ACTION_USER_PASSWORD_RESET = "USER_PASSWORD_RESET";
    private static final String ACTION_USER_MFA_RESET = "USER_MFA_RESET";
    static final String SELF_RESET_MFA_MESSAGE = "You cannot reset your own multi-factor authentication here. Ask another administrator.";
    private static final String ACTION_USER_UNLOCKED = "USER_UNLOCKED";
    private static final String ACTION_USER_FORCE_LOGOUT = "USER_FORCE_LOGOUT";
    private static final String ACTION_USER_ROLE_UPDATED = "USER_ROLE_UPDATED";
    private static final String ACTION_USER_EDUCATION_ADDED = "USER_EDUCATION_ADDED";
    private static final String ACTION_USER_EDUCATION_UPDATED = "USER_EDUCATION_UPDATED";
    private static final String ACTION_USER_EDUCATION_DELETED = "USER_EDUCATION_DELETED";
    private static final String ACTION_USER_CERTIFICATION_ADDED = "USER_CERTIFICATION_ADDED";
    private static final String ACTION_USER_CERTIFICATION_UPDATED = "USER_CERTIFICATION_UPDATED";
    private static final String ACTION_USER_CERTIFICATION_DELETED = "USER_CERTIFICATION_DELETED";
    private static final String ACTION_DOCUMENT_ADMINISTRATION_UPDATED = "DOCUMENT_ADMINISTRATION_UPDATED";

    /** Signs a change to the document workflow rules; optional only so that older test wiring still builds, never skipped at run time. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SecurityChangeSignatureService securityChangeSignatureService;

    private final UserAccountRepository userRepository;
    private final UserEducationRepository educationRepository;
    private final UserCertificationRepository certificationRepository;
    private final BusinessUnitRepository businessUnitRepository;
    private final DepartmentRepository departmentRepository;
    private final PositionRepository positionRepository;
    private final UserLanguageRepository userLanguageRepository;
    private final RoleDefinitionRepository roleRepository;
    private final PermissionRepository permissionRepository;
    private final PermissionEvaluationService permissionEvaluationService;
    private final DocumentWorkflowSettingRepository documentWorkflowSettingRepository;
    private final AuthSessionRepository sessionRepository;
    private final AuthAuditService auditService;
    private final CurrentUserService currentUserService;
    private final TokenService tokenService;
    private final org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;
    private final AuditTrailService auditTrailService;
    private final SystemConfigurationService systemConfigurationService;
    private final com.eqms.service.authorization.AuthorizationEngineService authorizationEngineService;
    private final FileStorageService fileStorageService;
    private final NotificationDispatcher notificationDispatcher;
    private final EmailService emailService;
    private final WorkflowActionPolicyRepository workflowActionPolicyRepository;
    private final com.eqms.repository.UserAccessProfileRepository userAccessProfileRepository;
    private final SodConstraintService sodConstraintService;

    @org.springframework.beans.factory.annotation.Autowired
    private ElectronicSignatureService electronicSignatureService;

    @org.springframework.beans.factory.annotation.Autowired
    private ClamAvScanService clamAvScanService;

    @org.springframework.beans.factory.annotation.Autowired
    private com.eqms.repository.RevisionWorkflowParticipantRepository revisionWorkflowParticipantRepository;

    @org.springframework.beans.factory.annotation.Autowired
    private EmergencyAccountChangeGuard emergencyAccountChangeGuard;

    // Reset MFA (SECURITY-AUTHORIZATION-REVIEW D4). AuthService owns the sign-in flow and already depends on this service, so these two repositories are used directly.
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.repository.MfaFactorRepository mfaFactorRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.repository.MfaTrustedDeviceRepository mfaTrustedDeviceRepository;

    /**
     * Suspending/terminating a user is deliberately never blocked by their open workflow work
     * (a leaver must be cut off immediately), but a Revision waiting on a Reviewer/Approver who
     * can no longer sign in would otherwise sit in Pending Review/Approval with no signal to
     * anyone. Record it on each affected Revision's own audit trail so the coordinator finds it
     * there; the assignee can then be replaced via the active-workflow configuration.
     */
    private void recordStrandedWorkflowAssignments(UserAccount actor, UserAccount user, String action) {
        List<com.eqms.entity.RevisionWorkflowParticipant> pending = revisionWorkflowParticipantRepository
                .findAllByUser_IdAndActionStatusAndRevision_Status_CodeIn(
                        user.getId(), "PENDING", List.of("PENDING_REVIEW", "PENDING_APPROVAL"));
        for (com.eqms.entity.RevisionWorkflowParticipant participant : pending) {
            com.eqms.entity.DocumentRevisionRecord revision = participant.getRevision();
            String status = revision.getStatus() == null ? null : revision.getStatus().getCode();
            auditTrailService.logAs(
                    actor,
                    "REVISION",
                    revision.getRevisionName(),
                    revision.getId(),
                    "WORKFLOW_ASSIGNEE_UNAVAILABLE",
                    status,
                    status,
                    participant.getParticipantType() + " " + user.getFullName() + " was " + action
                            + " while their action is still pending; this revision cannot progress until "
                            + "that assignment is replaced."
            );
        }
        if (pending.isEmpty()) {
            return;
        }
        List<UserAccount> coordinators = userRepository.findAllByStatus(UserStatus.Active).stream()
                .filter(candidate -> permissionEvaluationService.hasPermission(candidate, "documents.workspace.operate"))
                .toList();
        if (coordinators.isEmpty()) {
            return;
        }
        for (com.eqms.entity.RevisionWorkflowParticipant participant : pending) {
            com.eqms.entity.DocumentRevisionRecord revision = participant.getRevision();
            com.eqms.entity.DocumentRecord document = revision.getDocument();
            Map<String, String> variables = new java.util.HashMap<>();
            variables.put("documentNumber", document == null || document.getDocumentNumber() == null ? "" : document.getDocumentNumber());
            variables.put("documentTitle", document == null || document.getDocumentName() == null ? "" : document.getDocumentName());
            variables.put("revisionNumber", revision.getRevisionNumber() == null ? "" : revision.getRevisionNumber());
            variables.put("participantType", participant.getParticipantType() == null ? "" : participant.getParticipantType().toLowerCase(java.util.Locale.ROOT));
            variables.put("fullName", user.getFullName() == null ? user.getUsername() : user.getFullName());
            variables.put("actionUrl", "/documents/revisions/" + revision.getId());
            variables.put("relatedEntityType", "revision");
            variables.put("relatedEntityId", String.valueOf(revision.getId()));
            dispatchAfterCommit("document.participant_unavailable", coordinators, variables);
        }
    }

    /**
     * Messages about an account or its access are sent after the transaction committed: a database guard (the emergency account of the network policy) is checked at commit and may still
     * roll the change back, and no one must be told about a change that did not happen. A failure to send is logged; it does not undo the change.
     */
    /** The modules that follow the record of a person (Training Management); called after the change is committed, and a failure never hides the change. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private List<UserLifecycleListener> lifecycleListeners;

    private void tellListeners(UUID userId, String change) {
        if (lifecycleListeners == null || lifecycleListeners.isEmpty() || userId == null) return;
        Runnable tell = () -> {
            for (UserLifecycleListener listener : lifecycleListeners) {
                try {
                    listener.userChanged(userId, change);
                } catch (RuntimeException failure) {
                    log.warn("A module could not be told about '{}' of a user after the change was committed", change);
                }
            }
        };
        if (!org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            tell.run();
            return;
        }
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
            @Override
            public void afterCommit() {
                tell.run();
            }
        });
    }

    private void dispatchAfterCommit(String eventCode, List<UserAccount> recipients, Map<String, String> variables) {
        List<UserAccount> to = List.copyOf(recipients);
        Map<String, String> values = new java.util.HashMap<>(variables);
        Runnable send = () -> {
            try {
                notificationDispatcher.dispatchIndependently(eventCode, to, values);
            } catch (RuntimeException ex) {
                log.warn("Notification '{}' could not be sent after the change was committed", eventCode);
            }
        };
        if (!org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            send.run();
            return;
        }
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
            @Override
            public void afterCommit() {
                send.run();
            }
        });
    }

    public UserManagementService(
            UserAccountRepository userRepository,
            UserEducationRepository educationRepository,
            UserCertificationRepository certificationRepository,
            BusinessUnitRepository businessUnitRepository,
            DepartmentRepository departmentRepository,
            PositionRepository positionRepository,
            UserLanguageRepository userLanguageRepository,
            RoleDefinitionRepository roleRepository,
            PermissionRepository permissionRepository,
            PermissionEvaluationService permissionEvaluationService,
            DocumentWorkflowSettingRepository documentWorkflowSettingRepository,
            AuthSessionRepository sessionRepository,
            AuthAuditService auditService,
            CurrentUserService currentUserService,
            TokenService tokenService,
            org.springframework.security.crypto.password.PasswordEncoder passwordEncoder,
            AuditTrailService auditTrailService,
            SystemConfigurationService systemConfigurationService,
            FileStorageService fileStorageService,
            @org.springframework.context.annotation.Lazy com.eqms.service.authorization.AuthorizationEngineService authorizationEngineService,
            NotificationDispatcher notificationDispatcher,
            EmailService emailService,
            WorkflowActionPolicyRepository workflowActionPolicyRepository,
            com.eqms.repository.UserAccessProfileRepository userAccessProfileRepository,
            SodConstraintService sodConstraintService
    ) {
        this.userRepository = userRepository;
        this.educationRepository = educationRepository;
        this.certificationRepository = certificationRepository;
        this.businessUnitRepository = businessUnitRepository;
        this.departmentRepository = departmentRepository;
        this.positionRepository = positionRepository;
        this.userLanguageRepository = userLanguageRepository;
        this.roleRepository = roleRepository;
        this.permissionRepository = permissionRepository;
        this.permissionEvaluationService = permissionEvaluationService;
        this.documentWorkflowSettingRepository = documentWorkflowSettingRepository;
        this.sessionRepository = sessionRepository;
        this.auditService = auditService;
        this.currentUserService = currentUserService;
        this.tokenService = tokenService;
        this.passwordEncoder = passwordEncoder;
        this.auditTrailService = auditTrailService;
        this.systemConfigurationService = systemConfigurationService;
        this.fileStorageService = fileStorageService;
        this.authorizationEngineService = authorizationEngineService;
        this.notificationDispatcher = notificationDispatcher;
        this.emailService = emailService;
        this.workflowActionPolicyRepository = workflowActionPolicyRepository;
        this.userAccessProfileRepository = userAccessProfileRepository;
        this.sodConstraintService = sodConstraintService;
    }

    public PageResponse<UserManagementResponse> getUsers(
            int page,
            int limit,
            String search,
            String role,
            String status,
            String online,
            String businessUnit,
            String department,
            String position,
            String dateFrom,
            String dateTo,
            String suspendFrom,
            String suspendTo,
            String terminateFrom,
            String terminateTo,
            String sortBy,
            String sortDirection,
            boolean includeTerminated
    ) {
        return getUsers(page, limit, search, role, status, online, businessUnit, department, position,
                dateFrom, dateTo, suspendFrom, suspendTo, terminateFrom, terminateTo,
                sortBy, sortDirection, includeTerminated, null, null);
    }

    public PageResponse<UserManagementResponse> getUsers(
            int page,
            int limit,
            String search,
            String role,
            String status,
            String online,
            String businessUnit,
            String department,
            String position,
            String dateFrom,
            String dateTo,
            String suspendFrom,
            String suspendTo,
            String terminateFrom,
            String terminateTo,
            String sortBy,
            String sortDirection,
            boolean includeTerminated,
            String lastUpdatedFrom,
            String lastUpdatedTo
    ) {
        return getUsers(page, limit, search, role, status, online, businessUnit, department, position,
                dateFrom, dateTo, suspendFrom, suspendTo, terminateFrom, terminateTo,
                sortBy, sortDirection, includeTerminated, lastUpdatedFrom, lastUpdatedTo, null);
    }

    /** The genders a user account can hold; the list filter accepts only these (or All). */
    private static final Set<String> GENDERS = Set.of("Male", "Female", "Other");

    public PageResponse<UserManagementResponse> getUsers(
            int page,
            int limit,
            String search,
            String role,
            String status,
            String online,
            String businessUnit,
            String department,
            String position,
            String dateFrom,
            String dateTo,
            String suspendFrom,
            String suspendTo,
            String terminateFrom,
            String terminateTo,
            String sortBy,
            String sortDirection,
            boolean includeTerminated,
            String lastUpdatedFrom,
            String lastUpdatedTo,
            String gender
    ) {
        return getUsers(page, limit, search, role, status, online, businessUnit, department, position,
                dateFrom, dateTo, suspendFrom, suspendTo, terminateFrom, terminateTo,
                sortBy, sortDirection, includeTerminated, lastUpdatedFrom, lastUpdatedTo, gender, null);
    }

    /** What the MFA filter of the user list accepts besides All: the authenticator app, the e-mail code, neither, no authenticator app (what the Dashboard card counts),
     *  or required but not set up (the same test as UserManagementResponse#mfaSetupRequired). */
    private static final Set<String> MFA_FILTERS = Set.of("app", "email", "none", "noapp", "required");

    public PageResponse<UserManagementResponse> getUsers(
            int page,
            int limit,
            String search,
            String role,
            String status,
            String online,
            String businessUnit,
            String department,
            String position,
            String dateFrom,
            String dateTo,
            String suspendFrom,
            String suspendTo,
            String terminateFrom,
            String terminateTo,
            String sortBy,
            String sortDirection,
            boolean includeTerminated,
            String lastUpdatedFrom,
            String lastUpdatedTo,
            String gender,
            String mfa
    ) {
        String mfaFilter = mfa == null || mfa.isBlank() || "All".equalsIgnoreCase(mfa) ? null : mfa.trim().toLowerCase(java.util.Locale.ROOT);
        if (mfaFilter != null && !MFA_FILTERS.contains(mfaFilter)) throw new IllegalArgumentException("Invalid MFA filter");
        String genderFilter =gender == null || gender.isBlank() || "All".equalsIgnoreCase(gender) ? null : gender.trim();
        if (genderFilter != null && !GENDERS.contains(genderFilter)) throw new IllegalArgumentException("Invalid gender");
        int safePage = Math.max(page, 1);
        int safeLimit = Math.max(limit, 1);
        String sortProperty = resolveSortProperty(sortBy);
        Sort.Direction direction = "desc".equalsIgnoreCase(sortDirection) ? Sort.Direction.DESC : Sort.Direction.ASC;
        // The MFA column is two flags; sorting by it orders by the authenticator app first, then by the e-mail code.
        Sort primarySort = "mfa".equals(sortBy)
                ? Sort.by(direction, "mfaEnabled").and(Sort.by(direction, "mfaEmailFallbackEnabled"))
                : Sort.by(direction, sortProperty);
        PageRequest pageable = PageRequest.of(safePage - 1, safeLimit, primarySort.and(Sort.by("id")));
        LocalDate updatedFrom = parseDate(lastUpdatedFrom);
        LocalDate updatedTo = parseDate(lastUpdatedTo);
        if ((lastUpdatedFrom != null && !lastUpdatedFrom.isBlank() && updatedFrom == null)
                || (lastUpdatedTo != null && !lastUpdatedTo.isBlank() && updatedTo == null)
                || (updatedFrom != null && updatedTo != null && updatedFrom.isAfter(updatedTo))) {
            throw new IllegalArgumentException("Invalid Last Updated date range");
        }
        Specification<UserAccount> specification = buildSpecification(
                search, role, status, online, businessUnit, department, position, dateFrom, dateTo,
                suspendFrom, suspendTo, terminateFrom, terminateTo, includeTerminated);
        specification = specification.and((root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> dates = new ArrayList<>();
            if (updatedFrom != null) dates.add(cb.greaterThanOrEqualTo(root.get("updatedAt"), updatedFrom.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
            if (updatedTo != null) dates.add(cb.lessThan(root.get("updatedAt"), updatedTo.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
            if (genderFilter != null) dates.add(cb.equal(root.get("gender"), genderFilter));
            // The same two flags the list shows in its MFA column: the authenticator app (mfaEnabled) and the code sent by e-mail.
            if ("app".equals(mfaFilter)) dates.add(cb.isTrue(root.get("mfaEnabled")));
            if ("email".equals(mfaFilter)) dates.add(cb.isTrue(root.get("mfaEmailFallbackEnabled")));
            if ("noapp".equals(mfaFilter)) dates.add(cb.isFalse(root.get("mfaEnabled")));
            if ("required".equals(mfaFilter)) {
                dates.add(cb.isFalse(root.get("mfaEnabled")));
                if (!systemConfigurationService.isMfaRequiredGlobally()) dates.add(cb.isTrue(root.get("mfaRequiredByAdmin")));
            }
            if ("none".equals(mfaFilter)) {
                dates.add(cb.isFalse(root.get("mfaEnabled")));
                dates.add(cb.isFalse(root.get("mfaEmailFallbackEnabled")));
            }
            return cb.and(dates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        });
        Page<UserAccount> result = userRepository.findAll(specification, pageable);

        List<UUID> pageUserIds = result.getContent().stream()
                .map(UserAccount::getId)
                .toList();
        Set<UUID> activeSessionUserIds = activeSessionUserIds(pageUserIds);
        Set<UUID> onlineUserIds = onlineSessionUserIds(pageUserIds);
        Map<UUID, List<String>> accessProfileNamesByUser = batchAccessProfileNames(pageUserIds);
        // The row menu needs what the signed-in user may do with each account. The permissions are the same for every row, so each is read once for
        // the page; only the lock of the account differs per row. The menu then opens without a request of its own.
        UserAccount currentUser = currentUserService.requireCurrentUser();
        Map<String, Boolean> heldPermissions = new HashMap<>();

        List<UserManagementResponse> users = result.getContent()
                .stream()
                .map(user -> toResponse(user, false, activeSessionUserIds.contains(user.getId()), onlineUserIds.contains(user.getId()),
                        accessProfileNamesByUser.getOrDefault(user.getId(), List.of()),
                        buildCapabilities(user.getId(), isLockedOut(user), java.util.Objects.equals(user.getId(), currentUser.getId()), user.isMfaEnabled(),
                                code -> heldPermissions.computeIfAbsent(code, c -> permissionEvaluationService.hasPermission(currentUser, c)))))
                .toList();

        return new PageResponse<>(
                users,
                new PaginationResponse(
                        safePage,
                        safeLimit,
                        result.getTotalElements(),
                        result.getTotalPages()
                )
        );
    }

    public UserManagementResponse getUser(UUID id) {
        return getUser(id, true);
    }

    /**
     * Reads one user while allowing callers that only need the profile shell to defer expensive
     * tab-specific data (education and certifications). The default
     * overload remains detailed for existing callers; authorization is unchanged at the
     * controller boundary.
     */
    public UserManagementResponse getUser(UUID id, boolean includeDetails) {
        UserAccount user = requireUser(id);
        return toResponse(user, includeDetails, hasActiveSession(user.getId()), hasOnlineSession(user.getId()));
    }

    /**
     * Minimal Direct Manager picker data for the User Profile editor.  This deliberately avoids
     * {@link #getUsers} because that paginated admin-list projection enriches every row with
     * sessions and access profiles that the picker never displays.
     * Its candidate scope remains aligned with the default User Management list: non-terminated
     * human users only.  Authorization is enforced by the controller's user-view gate.
     */
    public List<LookupItemResponse> getManagerOptions() {
        return userRepository.findAllByStatusNotAndIdNotOrderByEmployeeCodeAsc(
                        UserStatus.Terminated,
                        SystemActorProvider.SYSTEM_ACTOR_ID)
                .stream()
                .map(user -> new LookupItemResponse(
                        user.getId().toString(),
                        user.getFullName(),
                        user.getEmployeeCode(),
                        user.getFullName(),
                        user.getFullName()))
                .toList();
    }

    /**
     * Next suggested Employee ID digits for the New User form, computed from just the
     * employeeCode column ({@link UserAccountRepository#findAllEmployeeCodes}) -- deliberately
     * avoids {@link #getUsers} for the same reason as {@link #getManagerOptions}. Terminated users
     * are included on purpose: their employeeCode is still uniqueness-constrained, so excluding
     * them could suggest a colliding code.
     */
    public String getNextEmployeeCodeSuggestion() {
        int max = userRepository.findAllEmployeeCodes().stream()
                .mapToInt(code -> {
                    java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("(\\d+)\\s*$").matcher(code);
                    return matcher.find() ? Integer.parseInt(matcher.group(1)) : 0;
                })
                .max()
                .orElse(0);
        return "NTP." + String.format("%04d", max + 1);
    }

    /**
     * A free username for the New User form, worked out by the server so the screen does not load the list of users to look for a collision.
     * Format: the last word of the name plus the first letters of the others, without accents ("Nguyễn Thế Hoàng" gives "hoangnt"); a number
     * is added when the name is taken. Terminated accounts count: their username stays unique. The server still checks again when the user is created.
     */
    public String suggestUsername(String fullName) {
        String base = usernameBase(fullName);
        String candidate = base;
        for (int counter = 1; !base.isEmpty() && userRepository.findByUsernameIgnoreCase(candidate).isPresent() && counter < 1000; counter++) {
            candidate = base + counter;
        }
        return candidate;
    }

    /** The last word of the name plus the first letters of the others, lower case, without accents; empty when the name has no letter or digit. */
    static String usernameBase(String fullName) {
        if (fullName == null || fullName.isBlank() || fullName.length() > 200) {
            return "";
        }
        String plain = java.text.Normalizer.normalize(fullName.trim(), java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D').toLowerCase(java.util.Locale.ROOT);
        String[] words = java.util.Arrays.stream(plain.split("\\s+")).map(word -> word.replaceAll("[^a-z0-9]", "")).filter(word -> !word.isEmpty()).toArray(String[]::new);
        if (words.length == 0) {
            return "";
        }
        StringBuilder base = new StringBuilder(words[words.length - 1]);
        for (int index = 0; index < words.length - 1; index++) {
            base.append(words[index].charAt(0));
        }
        return base.toString();
    }

    @Transactional
    public UserCreationResponse createUser(CreateUserRequest request, HttpServletRequest httpRequest) {
        // Giving an account its Access Profiles is assigning permissions, also while the account is created: it needs the same right as assigning them later.
        if (request.accessProfileIds() != null && !request.accessProfileIds().isEmpty()
                && !permissionEvaluationService.hasPermission(currentUserService.requireCurrentUser(), "security.access_profiles.assign")) {
            throw new org.springframework.security.access.AccessDeniedException("Only a user who may assign Access Profiles can give them to a new account");
        }
        validateCreateRequest(request);
        validateUniqueOnCreate(
                normalizeRequired(request.employeeCode(), "Employee ID"),
                normalizeRequired(request.username(), "Username"),
                normalizeRequired(request.email(), "Email")
        );

        // Resolve + SoD-validate the initial Access Profile selection BEFORE creating the account,
        // so a rejected combination never leaves a half-created user behind. Bundled into this same
        // action without a separate signature -- but still server-enforced, never trusting the FE's own
        // real-time SoD check (useSodAccessProfileCheck/SodViolationPanel) alone.
        List<RoleDefinition> initialAccessProfiles = resolveAccessProfiles(request.accessProfileIds());
        requireNoBlockingSodCombination(initialAccessProfiles);

        String rawPassword = generatePassword(null);
        UserAccount user = new UserAccount();
        applyCreateOrUpdate(user, request);
        String encoded = passwordEncoder.encode(rawPassword);
        user.setPasswordHash(encoded);

        // Prepopulate password history
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        if (security != null) {
            int historyCount = security.path("passwordHistoryCount").asInt(5);
            user.setPasswordHistory(systemConfigurationService.updatePasswordHistory(null, encoded, historyCount));
        }

        // Respect the administrator's Security configuration.  A newly
        // generated password is only treated as temporary when the policy is
        // enabled; previously this was hard-coded and the checkbox had no
        // effect.
        boolean forcePasswordChange = security == null
                || security.path("forcePasswordChangeOnFirstLogin").asBoolean(true);
        user.setMustChangePassword(forcePasswordChange);
        user.setPasswordChangedAt(forcePasswordChange ? null : Instant.now());
        user.setMfaEnabled(false);
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(null);
        user.setCreatedAt(Instant.now());
        user.setUpdatedAt(Instant.now());
        userRepository.save(user);
        syncPrimaryEducation(user, request.degree(), request.fieldOfStudy(), request.institution(), request.graduationYear(), request.gpa());
        assignInitialAccessProfiles(user, initialAccessProfiles, currentUserService.requireCurrentUser());

        auditService.log("user_created", user, auditDetails(
                "employeeCode", user.getEmployeeCode(),
                "username", user.getUsername(),
                "email", user.getEmail()
        ), clientIp(httpRequest), userAgent(httpRequest));

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_CREATED,
                null,
                user.getStatus() != null ? user.getStatus().name() : "Active",
                "Created user account: " + user.getUsername() + " (" + user.getEmployeeCode() + ")",
                com.eqms.util.AuditChanges.diff(null, toResponse(user, false)));

        // The sign-in details are e-mailed to the person (owner request 2026-12-03), with the step "change it at the first sign-in" when Security requires it.
        // A mandatory e-mail-only event: the password is never kept as an in-app notification. The button opens the sign-in page.
        notificationDispatcher.dispatch(
                forcePasswordChange ? NotificationMandatoryEvents.ACCOUNT_CREATED_TEMPORARY_PASSWORD : NotificationMandatoryEvents.ACCOUNT_CREATED,
                List.of(user), Map.of(
                        "username", user.getUsername(),
                        "email", user.getEmail() == null ? "" : user.getEmail(),
                        "tempPassword", rawPassword,
                        "actionUrl", "/login"
                ));

        tellListeners(user.getId(), "CREATED");
        return new UserCreationResponse(toResponse(user, true), rawPassword);
    }

    @Transactional
    public UserManagementResponse updateUser(UUID id, UpdateUserRequest request, HttpServletRequest httpRequest) {
        UserAccount user = requireUser(id);
        validateUpdateRequest(user, request);
        validateUniqueOnUpdate(
                user,
                request.employeeCode() == null ? null : normalizeRequired(request.employeeCode(), "Employee ID"),
                request.username() == null ? null : normalizeRequired(request.username(), "Username"),
                request.email() == null ? null : normalizeRequired(request.email(), "Email")
        );
        
        List<AuditTrailChangeResponse> changes = detectUserChanges(user, request);
        String previousEmail = user.getEmail();
        boolean wasMfaRequiredByAdmin = user.isMfaRequiredByAdmin();
        boolean wasMfaEnabled = user.isMfaEnabled();

        applyUpdate(user, request);
        EducationResponse previousEducation = primaryEducation(user);
        syncPrimaryEducation(user, request.degree(), request.fieldOfStudy(), request.institution(), request.graduationYear(), request.gpa());
        changes.addAll(com.eqms.util.AuditChanges.diff(previousEducation, primaryEducation(user)));

        // Admin turned the per-user MFA requirement OFF for someone who had already enrolled --
        // let them know they are no longer required to use MFA, so they don't assume it's still
        // mandatory (and, e.g., don't get locked out worrying their authenticator app is broken).
        if (wasMfaRequiredByAdmin && !user.isMfaRequiredByAdmin() && wasMfaEnabled) {
            notificationDispatcher.dispatch(NotificationMandatoryEvents.MFA_REQUIREMENT_REMOVED, List.of(user), Map.of());
        }

        auditService.log("user_updated", user, auditDetails(
                "employeeCode", user.getEmployeeCode(),
                "username", user.getUsername()
        ), clientIp(httpRequest), userAgent(httpRequest));

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_UPDATED,
                null,
                null,
                "Updated user profile for " + user.getFullName(),
                changes
        );
        for (AuditTrailChangeResponse change : changes) {
            String field = change.field() == null ? "" : change.field();
            if (field.equals("department")) tellListeners(user.getId(), "DEPARTMENT_CHANGED");
            else if (field.equals("position")) tellListeners(user.getId(), "POSITION_CHANGED");
            else if (field.equals("startDate")) tellListeners(user.getId(), "START_DATE_CHANGED");
        }

        return toResponse(user, true);
    }

    /**
     * Central chokepoint for every status transition (Q7). Any move away from Active revokes
     * all sessions and evicts the cached permission set immediately, so a suspended/terminated/
     * deactivated user cannot keep acting on a session or permission snapshot issued while they
     * were still Active. {@link com.eqms.auth.AuthTokenFilter} is the runtime enforcement point;
     * this method is what makes that enforcement actually bite the moment status changes.
     */
    void changeUserStatus(UserAccount user, UserStatus newStatus) {
        if (newStatus != UserStatus.Active) emergencyAccountChangeGuard.requireMayDeactivate(user.getId());
        UserStatus oldStatus = user.getStatus();
        user.setStatus(newStatus);
        if (oldStatus == UserStatus.Active && newStatus != UserStatus.Active) {
            revokeAllSessions(user.getId());
        }
        permissionEvaluationService.evictUserPermissionCache(user.getId());
    }

    /**
     * GMP gap fix (SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md Phase 4): a user holding
     * {@code settings.user.edit} could previously suspend/terminate/delete their own account
     * (self-escalation risk -- no identity check existed anywhere in the legacy path). Package-
     * visible so {@link UserResourceAdapter} can reuse the exact same rule for shadow-eval, per
     * the "reuse, don't duplicate" pattern established for Document/Revision adapters.
     */
    boolean isSelfTargetingBlocked(UUID actorId, UUID targetId, String actionCode) {
        return SELF_TARGET_GUARDED_ACTIONS.contains(actionCode) && actorId != null && actorId.equals(targetId);
    }

    /**
     * GMP gap fix: suspending/terminating/deleting the last remaining Active holder of
     * {@code settings.user.edit} would leave nobody able to reverse the action (self-lockout).
     * "Admin" is defined by the permission itself, not a display role name, per this project's
     * "never hard-code role names" rule. Package-visible for {@link UserResourceAdapter} reuse.
     */
    Optional<String> checkLastActiveAdminGuard(UUID targetId, String actionCode) {
        if (!SELF_TARGET_GUARDED_ACTIONS.contains(actionCode) || targetId == null) {
            return Optional.empty();
        }
        UserAccount target = userRepository.findById(targetId).orElse(null);
        if (target == null || target.getStatus() != UserStatus.Active
                || !permissionEvaluationService.hasPermission(target, "settings.user.edit")) {
            return Optional.empty();
        }
        long otherActiveAdmins = userRepository.findAll().stream()
                .filter(u -> u.getStatus() == UserStatus.Active && !u.getId().equals(targetId))
                .filter(u -> permissionEvaluationService.hasPermission(u, "settings.user.edit"))
                .count();
        return otherActiveAdmins == 0 ? Optional.of("LAST_ACTIVE_ADMIN_PROTECTED") : Optional.empty();
    }

    /** SUSPEND/TERMINATE require the signed actor to be the current user. Force logout is
     * intentionally confirmation-only and therefore does not use this helper. */
    private void requireValidActionSignature(UserAccount actor, String signatureToken) {
        if (signatureToken == null || signatureToken.isBlank()) {
            throw new IllegalArgumentException("Signature token is required");
        }
        var signatureClaims = tokenService.parseSignatureToken(signatureToken)
                .orElseThrow(() -> new UnauthorizedException("Invalid signature token"));
        if (!signatureClaims.principal().userId().equals(actor.getId())) {
            throw new UnauthorizedException("Signature token does not belong to current user");
        }
    }

    /**
     * SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md Phase 4 cutover rule 5 for USER (2026-08-11):
     * {@link com.eqms.service.authorization.AuthorizationEngineService} is now the sole decision
     * authority for SUSPEND/TERMINATE -- it folds together what used to be three separate
     * checks (flat {@code settings.user.edit} permission at the
     * controller, {@link #isSelfTargetingBlocked}, {@link #checkLastActiveAdminGuard}) into one
     * {@code authorize()} call, because {@link UserResourceAdapter} wires those same two guard
     * methods into {@code isWithinObjectScope}/{@code checkPrecondition} and the engine checks the
     * required permission itself (see {@code AuthorizationEngineService#authorize} steps). Real
     * traffic already confirmed 0 decision mismatches for USER before this cutover (see plan §9).
     * Fail-closed on any engine error, same policy as Document/Revision/Controlled Copy. Every
     * other user action (CREATE/VIEW/RESET_PASSWORD/FORCE_LOGOUT/UPDATE) intentionally stays on
     * the flat permission check at the controller -- Option 2 decision, not engine-ized this round.
     */
    private void requireUserActionAllowed(UUID targetId, String actionCode) {
        UserAccount actor = currentUserService.requireCurrentUser();
        com.eqms.service.authorization.AuthorizationDecision decision;
        try {
            decision = authorizationEngineService.authorize(
                    com.eqms.service.authorization.AuthorizationRequest.of(actor, "USER", targetId, actionCode));
        } catch (Exception e) {
            log.error("Authorization engine failed for user {} action {}: {}", targetId, actionCode, e.getMessage(), e);
            throw new org.springframework.security.access.AccessDeniedException(
                    "Unable to verify authorization for this action right now. Please try again.");
        }
        if (decision.allowed()) {
            return;
        }
        switch (decision.reasonCode()) {
            case "OUT_OF_SCOPE" -> throw new IllegalArgumentException(
                    "You cannot " + actionCode.toLowerCase(Locale.ROOT) + " your own account.");
            case "LAST_ACTIVE_ADMIN_PROTECTED" -> throw new IllegalArgumentException(
                    "Cannot " + actionCode.toLowerCase(Locale.ROOT) + " the last active administrator account.");
            case "MISSING_PERMISSION" -> throw new org.springframework.security.access.AccessDeniedException(
                    "Current user is not allowed to edit user accounts");
            default -> throw new org.springframework.security.access.AccessDeniedException(
                    "You are not authorized to perform this action.");
        }
    }

    @Transactional
    public UserManagementResponse suspendUser(UUID id, StatusActionRequest request, HttpServletRequest httpRequest) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        requireValidActionSignature(actor, request.signatureToken());
        requireUserActionAllowed(id, "SUSPEND");
        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;
        String reason = normalizeRequired(request.reason(), "Reason");
        // SOP.0003 5.1.1: Training Management must be able to tell a long leave from other reasons, so the kind is required here and not only on the screen.
        String kind = request.suspensionKind() == null || request.suspensionKind().isBlank() ? null : request.suspensionKind().trim().toUpperCase(java.util.Locale.ROOT);
        if (kind == null) throw new IllegalArgumentException("Kind of suspension is required");
        if (!java.util.Set.of("LONG_LEAVE", "OTHER").contains(kind)) throw new IllegalArgumentException("Kind of suspension is not valid");
        // A manual status decision takes precedence over any scheduler-owned access window.
        // Clearing the ownership marker prevents a future in-window pass from reinstating this user.
        user.setTimeLimitedGrantId(null);
        changeUserStatus(user, UserStatus.Suspended);
        user.setSuspendReason(reason);
        user.setSuspendedUntil(parseDateStrictOptional(request.date(), "Suspended Until", false));
        auditService.log("user_suspended", user, auditDetails(
                "reason", reason,
                "suspendedUntil", request.date()
        ), clientIp(httpRequest), userAgent(httpRequest));

        // the kind is kept in the entry of the Audit Trail: Training Management reads it when the person returns
        String comment = "Suspended user" + (kind == null ? "" : " [" + kind + "]") + ": " + reason;
        if (request.date() != null) {
            comment += " until " + request.date();
        }
        ElectronicSignature esig = electronicSignatureService.createEntitySignature("UserAccount", user.getId(), user.getFullName(), actor, request.signatureToken(), "USER_SUSPENDED", reason, null, oldStatus, UserStatus.Suspended.name());
        auditTrailService.logAs(
                actor,
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_SUSPENDED,
                oldStatus,
                UserStatus.Suspended.name(),
                comment,
                List.of(),
                esig == null ? null : esig.getId()
        );
        recordStrandedWorkflowAssignments(actor, user, "suspended");
        dispatchAfterCommit("user.account_suspended", List.of(user), Map.of());
        tellListeners(user.getId(), "SUSPENDED");

        return toResponse(user, true);
    }

    @Transactional
    public UserManagementResponse terminateUser(UUID id, StatusActionRequest request, HttpServletRequest httpRequest) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        requireValidActionSignature(actor, request.signatureToken());
        requireUserActionAllowed(id, "TERMINATE");
        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;
        String reason = normalizeRequired(request.reason(), "Reason");
        String terminationDate = normalizeRequired(request.date(), "Termination Date");
        // Termination is a manual decision and must not remain owned by a time-limited grant.
        user.setTimeLimitedGrantId(null);
        changeUserStatus(user, UserStatus.Terminated);
        user.setTerminationReason(reason);
        user.setTerminationDate(parseDateStrictOptional(terminationDate, "Termination Date", false));
        auditService.log("user_terminated", user, auditDetails(
                "reason", reason,
                "terminationDate", terminationDate
        ), clientIp(httpRequest), userAgent(httpRequest));

        String comment = "Terminated user: " + reason + " on " + terminationDate;
        ElectronicSignature esig = electronicSignatureService.createEntitySignature("UserAccount", user.getId(), user.getFullName(), actor, request.signatureToken(), "USER_TERMINATED", reason, null, oldStatus, UserStatus.Terminated.name());
        auditTrailService.logAs(
                actor,
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_TERMINATED,
                oldStatus,
                UserStatus.Terminated.name(),
                comment,
                List.of(),
                esig == null ? null : esig.getId()
        );
        recordStrandedWorkflowAssignments(actor, user, "terminated");
        dispatchAfterCommit("user.account_terminated", List.of(user), Map.of());

        return toResponse(user, true);
    }

    @Transactional
    public UserManagementResponse reinstateUser(UUID id, ReinstateRequest request, HttpServletRequest httpRequest) {
        UserAccount user = requireUser(id);
        // Reinstating gives the permissions back, so it is refused while the person holds a pair that a blocking Segregation of Duties rule forbids.
        List<String> blocked = sodConstraintService.blockingConflictsOf(user);
        if (!blocked.isEmpty()) {
            throw new IllegalStateException("Cannot reinstate this account: the person holds a blocked Segregation of Duties conflict — " + String.join("; ", blocked)
                    + ". Remove one of the access profiles first.");
        }
        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;
        user.setStatus(UserStatus.Active);
        user.setSuspendReason(null);
        user.setSuspendedUntil(null);
        user.setTerminationReason(null);
        user.setTerminationDate(null);
        auditService.log("user_reinstated", user, auditDetails(
                "reason", request == null ? null : request.reason()
        ), clientIp(httpRequest), userAgent(httpRequest));

        String comment = "Reinstated user: " + (request != null && request.reason() != null ? request.reason() : "No reason provided");
        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_REINSTATED,
                oldStatus,
                UserStatus.Active.name(),
                comment
        );

        tellListeners(user.getId(), "REINSTATED");

        return toResponse(user, true);
    }

    @Transactional
    public ResetPasswordResponse resetPassword(UUID id, UserResetPasswordRequest request, HttpServletRequest httpRequest) {
        // Owner decision (2026-11-17): Reset Password needs no electronic signature. The action is
        // still permission-gated (requireUserResetPassword) and recorded in the audit log/trail.
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        if (java.util.Objects.equals(actor.getId(), user.getId())) {
            throw new IllegalArgumentException(SELF_RESET_PASSWORD_MESSAGE);
        }
        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;

        String rawPassword;
        boolean customPassword = request != null && request.newPassword() != null && !request.newPassword().isBlank();
        if (customPassword) {
            rawPassword = request.newPassword();
            // Validate password policy
            systemConfigurationService.validatePasswordPolicy(rawPassword, user);

            // Validate password history
            com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
            if (security != null && security.path("preventPasswordReuse").asBoolean(true)) {
                int historyCount = security.path("passwordHistoryCount").asInt(5);
                systemConfigurationService.validatePasswordHistory(rawPassword, user.getPasswordHistory(), historyCount, passwordEncoder);
            }
        } else {
            rawPassword = generatePassword(user);
        }

        String newHash = passwordEncoder.encode(rawPassword);
        user.setPasswordHash(newHash);

        // Update password history
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        if (security != null) {
            int historyCount = security.path("passwordHistoryCount").asInt(5);
            user.setPasswordHistory(systemConfigurationService.updatePasswordHistory(user.getPasswordHistory(), newHash, historyCount));
        }

        user.setMustChangePassword(true);
        user.setPasswordChangedAt(Instant.now());
        user.setFailedLoginCount(0);
        user.setFailedSignatureCount(0);
        user.setLockedUntil(null);
        revokeAllSessions(user.getId());
        auditService.log("user_password_reset", user, auditDetails(
                "sendEmail", request != null && Boolean.TRUE.equals(request.sendEmail())
        ), clientIp(httpRequest), userAgent(httpRequest));

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_PASSWORD_RESET,
                oldStatus,
                user.getStatus() != null ? user.getStatus().name() : null,
                "Password reset for user " + user.getUsername()
        );
        // The new temporary password is e-mailed to the person (owner request 2026-11-17), the same way as for Unlock: a mandatory e-mail only event.
        // It is not put in the general "Password changed" notice, which is also sent after a person changed their own password.
        String baseUrl = httpRequest == null ? null : httpRequest.getHeader("Origin");
        if (baseUrl == null || baseUrl.isBlank()) {
            baseUrl = "http://localhost:3000";
        }
        notificationDispatcher.dispatch(NotificationMandatoryEvents.ACCOUNT_PASSWORD_RESET, List.of(user), Map.of(
                "username", user.getUsername(),
                "tempPassword", rawPassword,
                "loginLink", baseUrl + "/login"
        ));
        notificationDispatcher.dispatch("security.password_changed", List.of(user), Map.of());

        return new ResetPasswordResponse(rawPassword);
    }

    @Transactional
    public UnlockAccountResponse unlockUser(UUID id, UnlockUserRequest request, HttpServletRequest httpRequest) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        // Unlock now also issues a fresh temporary password -- the account was locked out after
        // repeated failed login attempts, so the old password is treated as compromised/forgotten
        // rather than handed back unchanged. Because it mutates the credential (same as Reset
        // Password), it requires the same e-signature re-authentication, not just a plain confirm.
        String signatureToken = request == null ? null : request.signatureToken();
        if (signatureToken == null || signatureToken.isBlank()) {
            throw new IllegalArgumentException("Signature token is required");
        }
        var signatureClaims = tokenService.parseSignatureToken(signatureToken)
                .orElseThrow(() -> new UnauthorizedException("Invalid signature token"));
        if (!signatureClaims.principal().userId().equals(actor.getId())) {
            throw new UnauthorizedException("Signature token does not belong to current user");
        }

        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;

        String rawPassword = generatePassword(user);
        String newHash = passwordEncoder.encode(rawPassword);
        user.setPasswordHash(newHash);

        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        if (security != null) {
            int historyCount = security.path("passwordHistoryCount").asInt(5);
            user.setPasswordHistory(systemConfigurationService.updatePasswordHistory(user.getPasswordHistory(), newHash, historyCount));
        }

        user.setMustChangePassword(true);
        user.setPasswordChangedAt(Instant.now());
        user.setFailedLoginCount(0);
        user.setFailedSignatureCount(0);
        user.setLockedUntil(null);
        revokeAllSessions(user.getId());

        auditService.log("user_unlocked", user, auditDetails(
                "reason", request.reason() == null ? "" : request.reason(),
                "passwordReset", true
        ), clientIp(httpRequest), userAgent(httpRequest));

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_UNLOCKED,
                oldStatus,
                user.getStatus() != null ? user.getStatus().name() : null,
                "Unlocked user account and issued a new temporary password: " + user.getUsername()
        );

        String baseUrl = httpRequest.getHeader("Origin");
        if (baseUrl == null || baseUrl.isBlank()) {
            baseUrl = "http://localhost:3000";
        }
        notificationDispatcher.dispatch(NotificationMandatoryEvents.ACCOUNT_UNLOCKED, List.of(user), Map.of(
                "username", user.getUsername(),
                "tempPassword", rawPassword,
                "loginLink", baseUrl + "/login"
        ));
        notificationDispatcher.dispatch("security.password_changed", List.of(user), Map.of());

        return new UnlockAccountResponse(rawPassword, toResponse(user, true));
    }

    /** "Logged in Users" admin screen -- every currently-live session (one row per session, so a
     *  user with two devices shows twice), server-side search/sort/pagination like {@link
     *  #getUsers}. Read-only; the "Force Logout" action on a row reuses {@link #forceLogout} as-is
     *  (revokes every session that user holds, not just the one row clicked -- the same behavior
     *  already exposed elsewhere for this action, so this screen doesn't introduce a second,
     *  narrower revocation path to keep in sync with it). */
    @Transactional
    public PageResponse<LoggedInSessionResponse> getLoggedInSessions(
            int page, int limit, String search, String sortBy, String sortDirection,
            String lastLoginFrom, String lastLoginTo,
            String sessionStartedFrom, String sessionStartedTo,
            String lastActivityFrom, String lastActivityTo
    ) {
        int safePage = Math.max(page, 1);
        int safeLimit = Math.max(limit, 1);
        String sortProperty = resolveSessionSortProperty(sortBy);
        Sort.Direction direction = "desc".equalsIgnoreCase(sortDirection) ? Sort.Direction.DESC : Sort.Direction.ASC;
        PageRequest pageable = PageRequest.of(safePage - 1, safeLimit, Sort.by(direction, sortProperty));

        Specification<AuthSession> spec = buildSessionSpecification(
                search, lastLoginFrom, lastLoginTo, sessionStartedFrom, sessionStartedTo, lastActivityFrom, lastActivityTo
        );
        Page<AuthSession> result = sessionRepository.findAll(spec, pageable);
        Instant onlineSince = Instant.now().minus(java.time.Duration.ofMinutes(5));

        List<LoggedInSessionResponse> rows = result.getContent().stream()
                .map(session -> {
                    UserAccount u = session.getUser();
                    boolean online = session.getLastActivityAt() != null && session.getLastActivityAt().isAfter(onlineSince);
                    return new LoggedInSessionResponse(
                            session.getId(),
                            u.getId(),
                            u.getEmployeeCode(),
                            u.getFullName(),
                            u.getUsername(),
                            u.getEmail(),
                            u.getDepartment(),
                            u.getPosition(),
                            com.eqms.util.DeviceDescriptions.forSession(session.getDeviceName(), session.getUserAgent()),
                            session.getIpAddress(),
                            session.getUserAgent(),
                            session.isCurrentSession(),
                            online,
                            u.getLastLoginAt(),
                            session.getCreatedAt(),
                            session.getLastActivityAt(),
                            session.getExpiresAt()
                    );
                })
                .toList();

        return new PageResponse<>(
                rows,
                new PaginationResponse(safePage, safeLimit, result.getTotalElements(), result.getTotalPages())
        );
    }

    /** Live AND online sessions only (status=ACTIVE, not revoked, not expired, and activity within
     *  the last 5 minutes -- the same "Online" definition used elsewhere) plus an optional search
     *  across the owning user's name/username/email/employee code and the session's IP address,
     *  plus optional date-range filters (all server-side) -- Last Login Range (the owning user's
     *  {@code lastLoginAt}), Session Started Range ({@code createdAt}) and Last Activity Range
     *  ({@code lastActivityAt}). Date strings are "yyyy-MM-dd"; each range is inclusive of the
     *  whole "to" day. Offline sessions are deliberately excluded from this screen entirely (not
     *  just badge-labeled) -- this is the "Logged in Users" screen, not a full session history. */
    private Specification<AuthSession> buildSessionSpecification(
            String search,
            String lastLoginFrom, String lastLoginTo,
            String sessionStartedFrom, String sessionStartedTo,
            String lastActivityFrom, String lastActivityTo
    ) {
        return (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("status"), AuthSession.SessionStatus.ACTIVE));
            predicates.add(cb.isNull(root.get("revokedAt")));
            predicates.add(cb.greaterThan(root.get("expiresAt"), Instant.now()));
            predicates.add(cb.greaterThan(root.get("lastActivityAt"), Instant.now().minus(java.time.Duration.ofMinutes(5))));
            var user = root.join("user");
            if (search != null && !search.isBlank()) {
                String q = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(cb.or(
                        com.eqms.util.SearchText.like(cb, user.get("fullName"), q),
                        com.eqms.util.SearchText.like(cb, user.get("username"), q),
                        com.eqms.util.SearchText.like(cb, user.get("email"), q),
                        com.eqms.util.SearchText.like(cb, user.get("employeeCode"), q),
                        com.eqms.util.SearchText.like(cb, cb.coalesce(root.get("ipAddress"), ""), q)
                ));
            }
            addInstantRangePredicate(predicates, cb, user.get("lastLoginAt"), lastLoginFrom, lastLoginTo);
            addInstantRangePredicate(predicates, cb, root.get("createdAt"), sessionStartedFrom, sessionStartedTo);
            addInstantRangePredicate(predicates, cb, root.get("lastActivityAt"), lastActivityFrom, lastActivityTo);
            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };
    }

    /** Shared helper for an inclusive [from, to] date-range predicate on an Instant column, dates
     *  given as "yyyy-MM-dd" (whole "to" day included). */
    private void addInstantRangePredicate(
            List<jakarta.persistence.criteria.Predicate> predicates,
            jakarta.persistence.criteria.CriteriaBuilder cb,
            jakarta.persistence.criteria.Path<Instant> path,
            String from, String to
    ) {
        if (from != null && !from.isBlank()) {
            LocalDate parsed = parseDate(from);
            if (parsed != null) {
                predicates.add(cb.greaterThanOrEqualTo(path, parsed.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
            }
        }
        if (to != null && !to.isBlank()) {
            LocalDate parsed = parseDate(to);
            if (parsed != null) {
                predicates.add(cb.lessThanOrEqualTo(path, parsed.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).minusNanos(1).toInstant()));
            }
        }
    }

    private String resolveSessionSortProperty(String sortBy) {
        if (sortBy == null || sortBy.isBlank()) {
            return "lastActivityAt";
        }
        return switch (sortBy) {
            case "fullName" -> "user.fullName";
            case "username" -> "user.username";
            case "email" -> "user.email";
            case "lastLogin" -> "user.lastLoginAt";
            case "deviceName" -> "deviceName";
            case "ipAddress" -> "ipAddress";
            case "createdAt" -> "createdAt";
            case "lastActivityAt" -> "lastActivityAt";
            default -> "lastActivityAt";
        };
    }

    @Transactional
    public void forceLogout(UUID id, ForceLogoutRequest request, HttpServletRequest httpRequest) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        if (request == null || request.reason() == null || request.reason().isBlank()) {
            throw new IllegalArgumentException("Reason is required");
        }

        String oldStatus = user.getStatus() != null ? user.getStatus().name() : null;
        revokeAllSessions(user.getId());

        auditService.log("user_force_logout", user, auditDetails(
                "reason", request.reason()
        ), clientIp(httpRequest), userAgent(httpRequest));

        auditTrailService.logAs(
                actor,
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_FORCE_LOGOUT,
                oldStatus,
                "REVOKED",
                "Logged out immediately: " + request.reason(),
                com.eqms.util.AuditChanges.reason("Reason", request.reason()),
                null);
    }

    /**
     * Another person lost the device of their authenticator (SECURITY-AUTHORIZATION-REVIEW D4, owner 2026-11-18; 21 CFR 11.300(c): loss management with rigorous controls
     * before a replacement). The administrator signs, with a reason; the authenticator and the trusted devices of the person are switched off, every session is signed out, the
     * person is told by e-mail and enrols again at the next sign-in. Nothing is checked or changed before the signature is valid, and the person's own account is refused (an
     * administrator cannot clear their own second factor). Its permission, settings.user.reset_mfa, is checked at the controller and decides the capability.
     */
    @Transactional
    public void resetMfa(UUID id, com.eqms.dto.user.ResetMfaRequest request, HttpServletRequest httpRequest) {
        UserAccount actor = currentUserService.requireCurrentUser();
        UserAccount user = requireUser(id);
        if (java.util.Objects.equals(actor.getId(), user.getId())) {
            throw new IllegalArgumentException(SELF_RESET_MFA_MESSAGE);
        }
        String reason = normalizeRequired(request == null ? null : request.reason(), "Reason");
        requireValidActionSignature(actor, request.signatureToken());
        boolean hasFactor = mfaFactorRepository != null && mfaFactorRepository.findAllByUserId(user.getId()).stream().anyMatch(com.eqms.entity.MfaFactor::isEnabled);
        if (!user.isMfaEnabled() && !hasFactor) {
            throw new IllegalArgumentException(user.getFullName() + " has no multi-factor authentication set up, so there is nothing to reset.");
        }

        int devices = 0;
        if (mfaFactorRepository != null) {
            mfaFactorRepository.findAllByUserId(user.getId()).forEach(factor -> factor.setEnabled(false));
        }
        user.setMfaEnabled(false);
        if (mfaTrustedDeviceRepository != null) {
            Instant now = Instant.now();
            for (var device : mfaTrustedDeviceRepository.findAllByUser_Id(user.getId())) {
                if (device.getRevokedAt() == null) {
                    device.setRevokedAt(now);
                    devices++;
                }
            }
        }
        revokeAllSessions(user.getId());
        userRepository.save(user);

        auditService.log("user_mfa_reset", user, auditDetails(
                "reason", reason,
                "trustedDevicesRevoked", devices
        ), clientIp(httpRequest), userAgent(httpRequest));
        ElectronicSignature esig = electronicSignatureService.createEntitySignature("UserAccount", user.getId(), user.getFullName(), actor, request.signatureToken(), "USER_MFA_RESET", reason, null, "MFA enrolled", "MFA reset");
        auditTrailService.logAs(
                actor,
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_MFA_RESET,
                "MFA enrolled",
                "MFA reset",
                "Reset multi-factor authentication of user " + user.getUsername() + ": " + reason,
                List.of(
                        new AuditTrailChangeResponse("Multi-Factor Authentication", "Enrolled", "Reset (enrols again at the next sign-in)"),
                        new AuditTrailChangeResponse("Trusted Devices Revoked", null, String.valueOf(devices)),
                        new AuditTrailChangeResponse("Reason", null, reason)),
                esig == null ? null : esig.getId());
        dispatchAfterCommit(NotificationMandatoryEvents.ACCOUNT_MFA_RESET, List.of(user), Map.of());
    }

    public UserPermissionsResponse getPermissions(UUID id) {
        UserAccount user = requireUser(id);
        return new UserPermissionsResponse(
                user.getId().toString(),
                user.getRoleName(),
                permissionCodesForUser(user)
        );
    }

    /** Tells the UI which row-level actions the CURRENT user may perform on the target
     *  account, purely from real Access Profile permissions — no role-name shortcuts. */
    public com.eqms.dto.user.UserActionCapabilitiesResponse getUserCapabilities(UUID id) {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        UserAccount targetUser = requireUser(id);
        Map<String, Boolean> heldPermissions = new HashMap<>();
        return buildCapabilities(id, isLockedOut(targetUser), java.util.Objects.equals(targetUser.getId(), currentUser.getId()), targetUser.isMfaEnabled(),
                code -> heldPermissions.computeIfAbsent(code, c -> permissionEvaluationService.hasPermission(currentUser, c)));
    }

    private static boolean isLockedOut(UserAccount user) {
        return user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now());
    }

    /** The one place that decides the row actions, for the list and for the single-account endpoint: the permission checks are given as a function so a caller can read each permission once. */
    private com.eqms.dto.user.UserActionCapabilitiesResponse buildCapabilities(UUID id, boolean isLockedOut, boolean isSelf, boolean mfaEnrolled, java.util.function.Predicate<String> has) {
        Map<String, com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability> actions = new LinkedHashMap<>();
        actions.put("view", userCapability(has, "settings.user.view"));
        // Profile editing is a first-class row action.  The UI consumes this
        // capability to enable section edits, avatar changes and profile saves.
        // Keep it backed by the same permission used by the mutation endpoints
        // instead of inferring editability from a role name.
        actions.put("edit", userCapability(has, "settings.user.edit"));
        // Resetting revokes every session of the account, so doing it to your own account would end your own session.
        actions.put("resetPassword", userCapability(has, "settings.user.reset_password", !isSelf, SELF_RESET_PASSWORD_MESSAGE));
        // Credential recovery for someone who lost the device of their authenticator, with a permission of its own (V805); only offered when there is something to reset.
        actions.put("resetMfa", userCapability(has, "settings.user.reset_mfa", !isSelf && mfaEnrolled, isSelf ? SELF_RESET_MFA_MESSAGE : "This account has no multi-factor authentication set up."));
        actions.put("suspend", userCapability(has, "settings.user.edit"));
        actions.put("terminate", userCapability(has, "settings.user.edit"));
        actions.put("reinstate", userCapability(has, "settings.user.edit"));
        actions.put("forceLogout", userCapability(has, "settings.user.force_logout"));
        actions.put("unlock", userCapability(has, "settings.user.edit", isLockedOut, "Account is not currently locked."));

        return new com.eqms.dto.user.UserActionCapabilitiesResponse(id.toString(), actions);
    }

    private com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability userCapability(java.util.function.Predicate<String> has, String permissionCode) {
        boolean allowed = has.test(permissionCode);
        return new com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability(
                allowed,
                allowed ? null : "You do not have permission to perform this action.",
                permissionCode
        );
    }

    private com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability userCapability(
            java.util.function.Predicate<String> has, String permissionCode, boolean statusEligible, String statusIneligibleReason) {
        if (!has.test(permissionCode)) {
            return new com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability(
                    false, "You do not have permission to perform this action.", permissionCode);
        }
        if (!statusEligible) {
            return new com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability(false, statusIneligibleReason, permissionCode);
        }
        return new com.eqms.dto.user.UserActionCapabilitiesResponse.ActionCapability(true, null, permissionCode);
    }

    public List<PermissionGroupResponse> getPermissionCatalog(String module, String search) {
        return getPermissionCatalog(module, search, null);
    }

    /**
     * Returns the permission catalog after applying only filters backed by persisted
     * permission data.  Keeping this filtering here ensures every administration
     * screen receives the same catalogue and does not infer policy attributes in
     * the browser.
     */
    public List<PermissionGroupResponse> getPermissionCatalog(String module, String search, String audit) {
        List<Permission> permissions;
        if (hasText(search)) {
            permissions = permissionRepository.searchPermissions(search.trim());
            if (hasText(module)) {
                String normalizedModule = module.trim().toLowerCase(Locale.ROOT);
                permissions = permissions.stream()
                        .filter(p -> normalizedModule.equalsIgnoreCase(p.getModuleKey()))
                        .toList();
            }
        } else if (hasText(module)) {
            permissions = permissionRepository.findAllByModuleKeyIgnoreCaseOrderByDisplayOrderAscCodeAsc(module.trim());
        } else if ("AUDIT".equalsIgnoreCase(audit)) {
            permissions = permissionRepository.findAllByRequiresAuditOrderByModuleKeyAscGroupKeyAscDisplayOrderAscCodeAsc(true);
        } else if ("NO_AUDIT".equalsIgnoreCase(audit)) {
            permissions = permissionRepository.findAllByRequiresAuditOrderByModuleKeyAscGroupKeyAscDisplayOrderAscCodeAsc(false);
        } else {
            permissions = permissionRepository.findAll().stream()
                .sorted(Comparator
                        .comparing((Permission permission) -> permission.getModuleKey() == null ? "" : permission.getModuleKey(), String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(permission -> permission.getGroupKey() == null ? permission.getCategory() : permission.getGroupKey(), String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(permission -> permission.getDisplayOrder() == null ? Integer.MAX_VALUE : permission.getDisplayOrder())
                        .thenComparing(Permission::getCode, String.CASE_INSENSITIVE_ORDER))
                .toList();
        }

        if (hasText(search) || hasText(module)) {
            if ("AUDIT".equalsIgnoreCase(audit)) {
            permissions = permissions.stream().filter(Permission::isRequiresAudit).toList();
            } else if ("NO_AUDIT".equalsIgnoreCase(audit)) {
            permissions = permissions.stream().filter(permission -> !permission.isRequiresAudit()).toList();
            }
        }

        Map<String, List<Permission>> grouped = permissions.stream()
                .collect(Collectors.groupingBy(
                        permission -> hasText(permission.getModuleKey()) ? permission.getModuleKey() : slugify(permission.getCategory()),
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        Map<String, List<PermissionLifecycleUsageResponse>> lifecycleUsagesByCode =
                buildLifecycleUsagesByPermissionCode(permissions.stream().map(Permission::getCode).collect(Collectors.toSet()));

        return grouped.entrySet().stream()
                .map(entry -> {
                    List<Permission> modulePerms = entry.getValue().stream()
                            .sorted(Comparator
                                    .comparing((Permission p) -> p.getGroupKey() == null ? "" : p.getGroupKey())
                                    .thenComparing(p -> p.getDisplayOrder() == null ? Integer.MAX_VALUE : p.getDisplayOrder()))
                            .toList();
                    Permission first = modulePerms.get(0);
                    List<PermissionCatalogItemResponse> items = modulePerms.stream()
                            .map(permission -> new PermissionCatalogItemResponse(
                                    permission.getCode(),
                                    permission.getName(),
                                    permission.getDescription(),
                                    permission.getModuleKey(),
                                    permission.getGroupKey(),
                                    permission.getDisplayOrder() == null ? 0 : permission.getDisplayOrder(),
                                    permission.isRequiresAudit(),
                                    lifecycleUsagesByCode.getOrDefault(permission.getCode(), List.of())
                            ))
                            .toList();
                    return new PermissionGroupResponse(
                            entry.getKey(),
                            first.getCategory(),
                            null,
                            items
                    );
                })
                .toList();
    }

    /**
     * Batched (single IN(...) query, no N+1) lookup of which workflow policies require each permission code.
     */
    Map<String, List<PermissionLifecycleUsageResponse>> buildLifecycleUsagesByPermissionCode(Set<String> codes) {
        if (codes.isEmpty()) {
            return Map.of();
        }
        Map<String, List<PermissionLifecycleUsageResponse>> result = new LinkedHashMap<>();
        for (WorkflowActionPolicy policy : workflowActionPolicyRepository.findAllByRequiredPermissionCodeInAndActiveTrue(codes)) {
            result.computeIfAbsent(policy.getRequiredPermissionCode(), k -> new ArrayList<>())
                    .add(new PermissionLifecycleUsageResponse(
                            policy.getObjectType(),
                            com.eqms.util.LifecycleStatusLabels.objectTypeLabel(policy.getObjectType()),
                            policy.getFromStatus(),
                            com.eqms.util.LifecycleStatusLabels.label(policy.getFromStatus()),
                            policy.getActionCode(),
                            com.eqms.util.LifecycleStatusLabels.actionLabel(policy.getActionCode())
                    ));
        }
        return result;
    }

    public List<String> getPermissionGroups(String module) {
        return permissionRepository.findAll().stream()
                .filter(p -> com.eqms.util.ModuleKeys.same(module, p.getModuleKey()))
                .map(Permission::getCategory)
                .filter(this::hasText)
                .distinct()
                .sorted(String.CASE_INSENSITIVE_ORDER)
                .toList();
    }

    public PageResponse<PermissionCatalogFlatResponse> getPermissionCatalogPaged(
            String module, String group, String search, int page, int limit, String sortBy, String sortDir) {
        List<Permission> permissions;
        if (hasText(search)) {
            permissions = permissionRepository.searchPermissions(search.trim());
            if (hasText(module)) {
                // a module is spelled in several ways in the permission table ("report" and "reports"): every spelling is the module
                permissions = permissions.stream()
                        .filter(p -> com.eqms.util.ModuleKeys.same(module, p.getModuleKey()))
                        .toList();
            }
        } else if (hasText(module)) {
            permissions = permissionRepository.findAll().stream()
                    .filter(p -> com.eqms.util.ModuleKeys.same(module, p.getModuleKey()))
                    .sorted(java.util.Comparator.comparing((Permission p) -> p.getDisplayOrder() == null ? Integer.MAX_VALUE : p.getDisplayOrder()).thenComparing(Permission::getCode))
                    .toList();
        } else {
            permissions = permissionRepository.findAll();
        }

        if (hasText(group)) {
            permissions = permissions.stream().filter(p -> group.equals(p.getCategory())).toList();
        }

        Map<String, List<PermissionLifecycleUsageResponse>> lifecycleUsagesByCode =
                buildLifecycleUsagesByPermissionCode(permissions.stream().map(Permission::getCode).collect(Collectors.toSet()));

        List<PermissionCatalogFlatResponse> flat = permissions.stream()
                .map(p -> new PermissionCatalogFlatResponse(
                        p.getCode(),
                        p.getName(),
                        p.getDescription(),
                        p.getModuleKey(),
                        p.getCategory(),
                        p.isRequiresAudit(),
                        lifecycleUsagesByCode.getOrDefault(p.getCode(), List.of())
                ))
                .collect(Collectors.toCollection(ArrayList::new));

        Comparator<PermissionCatalogFlatResponse> comparator = switch (sortBy == null ? "code" : sortBy) {
            case "name" -> Comparator.comparing(PermissionCatalogFlatResponse::name, String.CASE_INSENSITIVE_ORDER);
            case "module" -> Comparator.comparing(
                    (PermissionCatalogFlatResponse r) -> r.module() == null ? "" : r.module(), String.CASE_INSENSITIVE_ORDER);
            case "groupName" -> Comparator.comparing(
                    (PermissionCatalogFlatResponse r) -> r.groupName() == null ? "" : r.groupName(), String.CASE_INSENSITIVE_ORDER);
            default -> Comparator.comparing(PermissionCatalogFlatResponse::code, String.CASE_INSENSITIVE_ORDER);
        };
        if ("desc".equalsIgnoreCase(sortDir)) comparator = comparator.reversed();
        flat.sort(comparator);

        return PagedList.paginate(flat, page, limit);
    }

    // NOTE: the RoleDefinition-CRUD surface (getRoles/getRole/createRole/updateRole/deleteRole/
    // updateRolePermissions/getRoleByCode, formerly here) was removed -- it wrote to the legacy
    // role_permissions table, which EffectivePermissionService documents as never consulted for
    // entitlement (the real grant chain is Access Profile -> Permission Set -> Permission). The
    // FE never called any of these endpoints (verified: zero references in eqms/src). The
    // RoleDefinition entity/`roles` table itself is NOT legacy -- it is the live Access Profile
    // storage, still fully managed via AccessProfileService/SecurityAccessProfileController.

    @Transactional
    public DocumentAdministrationResponse getDocumentAdministration() {
        DocumentWorkflowSetting setting = requireDocumentWorkflowSetting();
        return new DocumentAdministrationResponse(
                setting.isReviewerNoApprove(),
                setting.isAuthorCannotBeReviewerOrApprover(),
                setting.isCoAuthorCannotBeReviewerOrApprover(),
                setting.isSameUserCannotHoldMultipleWorkflowRoles(),
                setting.isDcoCannotBeReviewerOrApprover(),
                setting.isReviewerAndApproverDifferentDepartments(),
                documentAdministrationRules(setting),
                setting.getVersion()
        );
    }

    /**
     * Server-owned policy definitions. The client renders this contract instead
     * of maintaining a separate copy of labels or rule semantics.
     */
    private List<DocumentAdministrationRuleResponse> documentAdministrationRules(DocumentWorkflowSetting setting) {
        return List.of(
                new DocumentAdministrationRuleResponse(
                        "reviewer-no-approve",
                        "Reviewer cannot approve the same revision",
                        "Prevents a participant assigned as Reviewer from also approving that revision.",
                        setting.isReviewerNoApprove()
                ),
                new DocumentAdministrationRuleResponse(
                        "author-cannot-be-reviewer-or-approver",
                        "Prevent Author from reviewing their own revision",
                        "When enabled, the Author cannot be assigned as Reviewer. Author approval is always prohibited.",
                        setting.isAuthorCannotBeReviewerOrApprover()
                ),
                new DocumentAdministrationRuleResponse(
                        "co-author-cannot-be-reviewer-or-approver",
                        "Prevent Co-author from reviewing their own revision",
                        "When enabled, a Co-author cannot be assigned as Reviewer. Co-author approval is always prohibited.",
                        setting.isCoAuthorCannotBeReviewerOrApprover()
                ),
                new DocumentAdministrationRuleResponse(
                        "same-user-cannot-hold-multiple-workflow-roles",
                        "Prevent multiple assigned workflow roles",
                        "Prevents the same participant from holding overlapping Co-author, Reviewer or Approver assignments.",
                        setting.isSameUserCannotHoldMultipleWorkflowRoles()
                ),
                new DocumentAdministrationRuleResponse(
                        "workflow-coordinator-cannot-be-reviewer-or-approver",
                        "Prevent workflow coordinator from reviewing or approving",
                        "Prevents a user with document-control workspace capability from being assigned as Reviewer or Approver.",
                        setting.isWorkflowCoordinatorCannotBeReviewerOrApprover()
                ),
                new DocumentAdministrationRuleResponse(
                        "reviewer-and-approver-different-departments",
                        "Require reviewer and approver from different departments",
                        "Requires the assigned Approver to belong to a department different from each assigned Reviewer.",
                        setting.isReviewerAndApproverDifferentDepartments()
                )
        );
    }

    @Transactional
    public DocumentAdministrationResponse updateDocumentAdministration(DocumentAdministrationRequest request, HttpServletRequest httpRequest) {
        // The rules decide who may review and approve a revision: a change is signed. Check the signature BEFORE any state change (a denied save has no side effect).
        UserAccount actor = currentUserService.requireCurrentUser();
        if (securityChangeSignatureService == null) {
            throw new IllegalStateException("The electronic signature service is not available");
        }
        securityChangeSignatureService.requireValidToken(actor, request.signatureToken());
        DocumentWorkflowSetting setting = requireDocumentWorkflowSetting();

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        changes.add(new AuditTrailChangeResponse("reviewerNoApprove", String.valueOf(setting.isReviewerNoApprove()), String.valueOf(request.reviewerNoApprove())));
        changes.add(new AuditTrailChangeResponse("authorCannotBeReviewerOrApprover", String.valueOf(setting.isAuthorCannotBeReviewerOrApprover()), String.valueOf(request.authorCannotBeReviewerOrApprover())));
        changes.add(new AuditTrailChangeResponse("coAuthorCannotBeReviewerOrApprover", String.valueOf(setting.isCoAuthorCannotBeReviewerOrApprover()), String.valueOf(request.coAuthorCannotBeReviewerOrApprover())));
        changes.add(new AuditTrailChangeResponse("sameUserCannotHoldMultipleWorkflowRoles", String.valueOf(setting.isSameUserCannotHoldMultipleWorkflowRoles()), String.valueOf(request.sameUserCannotHoldMultipleWorkflowRoles())));
        changes.add(new AuditTrailChangeResponse("dcoCannotBeReviewerOrApprover", String.valueOf(setting.isDcoCannotBeReviewerOrApprover()), String.valueOf(request.dcoCannotBeReviewerOrApprover())));
        changes.add(new AuditTrailChangeResponse("reviewerAndApproverDifferentDepartments", String.valueOf(setting.isReviewerAndApproverDifferentDepartments()), String.valueOf(request.reviewerAndApproverDifferentDepartments())));

        setting.setReviewerNoApprove(request.reviewerNoApprove());
        setting.setAuthorCannotBeReviewerOrApprover(request.authorCannotBeReviewerOrApprover());
        setting.setCoAuthorCannotBeReviewerOrApprover(request.coAuthorCannotBeReviewerOrApprover());
        setting.setSameUserCannotHoldMultipleWorkflowRoles(request.sameUserCannotHoldMultipleWorkflowRoles());
        setting.setDcoCannotBeReviewerOrApprover(request.dcoCannotBeReviewerOrApprover());
        setting.setReviewerAndApproverDifferentDepartments(request.reviewerAndApproverDifferentDepartments());
        auditService.log("document_administration_updated", actor,
                auditDetails(), clientIp(httpRequest), userAgent(httpRequest));

        String reason = request.reason();
        ElectronicSignature signature = securityChangeSignatureService.record(actor, request.signatureToken(),
                SecurityChangeSignatureService.MEANING_SOD_RULE_CHANGE,
                "DOCUMENT_WORKFLOW_SETTING", setting.getId(), "Document Workflow Settings", reason, null, null);
        auditTrailService.logAs(
                actor,
                "SYSTEM_CONFIGURATION",
                "Document Workflow Settings",
                setting.getId(),
                ACTION_DOCUMENT_ADMINISTRATION_UPDATED,
                null,
                null,
                (reason != null && !reason.isBlank())
                        ? "Updated document workflow administration configuration: " + reason
                        : "Updated document workflow administration configuration",
                changes,
                signature == null ? null : signature.getId()
        );

        return getDocumentAdministration();
    }

    public List<LookupItemResponse> getDepartments() {
        return departmentRepository.findAllByActiveTrueOrderByNameAsc()
                .stream()
                .map(department -> new LookupItemResponse(
                        department.getId().toString(),
                        department.getName(),
                        department.getCode(),
                        department.getName(),
                        department.getName()
                ))
                .toList();
    }

    public List<LookupItemResponse> getBusinessUnits() {
        return businessUnitRepository.findAll()
                .stream()
                .filter(BusinessUnit::isActive)
                .sorted((a, b) -> a.getName().compareToIgnoreCase(b.getName()))
                .map(unit -> new LookupItemResponse(
                        unit.getId().toString(),
                        unit.getName(),
                        unit.getCode(),
                        unit.getName(),
                        unit.getName()
                ))
                .toList();
    }

    public List<LookupItemResponse> getPositions() {
        return positionRepository.findAllByActiveTrueOrderByNameAsc()
                .stream()
                .map(position -> new LookupItemResponse(
                        position.getId().toString(),
                        position.getName(),
                        position.getCode(),
                        position.getName(),
                        position.getName()
                ))
                .toList();
    }

    public FilterOptionsResponse getFilterOptions() {
        List<LookupItemResponse> genders = List.of(
                option("Male"),
                option("Female"),
                option("Other")
        );
        List<LookupItemResponse> employmentTypes = List.of(
                option("Full-time"),
                option("Part-time"),
                option("Contract"),
                option("Intern")
        );
        List<LookupItemResponse> statuses = List.of(
                option("Active"),
                option("Inactive"),
                option("Pending"),
                option("Suspended"),
                option("Terminated")
        );
        // Filter dropdown for the "role" query param, which now actually filters by real Access
        // Profile membership (see buildSpecification) -- value is either the ACCESS_PROFILE_FILTER_
        // UNASSIGNED sentinel or a real access_profile_id, never a free-text role_name.
        List<LookupItemResponse> accessProfileFilterOptions = new ArrayList<>();
        accessProfileFilterOptions.add(new LookupItemResponse(
                null, "Unassigned", ACCESS_PROFILE_FILTER_UNASSIGNED, "Unassigned", ACCESS_PROFILE_FILTER_UNASSIGNED));
        roleRepository.findAll().stream()
                .filter(RoleDefinition::isActive)
                .sorted(Comparator.comparing(RoleDefinition::getName, String.CASE_INSENSITIVE_ORDER))
                .forEach(profile -> accessProfileFilterOptions.add(new LookupItemResponse(
                        profile.getId().toString(), profile.getName(), profile.getId().toString(),
                        profile.getName(), profile.getId().toString())));

        return new FilterOptionsResponse(
                accessProfileFilterOptions,
                genders,
                employmentTypes,
                statuses,
                getDepartments(),
                getBusinessUnits(),
                getPositions()
        );
    }

    @Transactional
    public EducationResponse addEducation(UUID userId, EducationRequest request) {
        UserAccount user = requireUser(userId);
        UserEducation education = new UserEducation();
        education.setUser(user);
        education.setDegree(request.degree());
        education.setFieldOfStudy(request.fieldOfStudy());
        education.setInstitution(request.institution());
        education.setGraduationYear(blankToNull(request.graduationYear()));
        education.setGpa(blankToNull(request.gpa()));
        educationRepository.save(education);

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_EDUCATION_ADDED,
                null,
                null,
                "Added academic qualification: " + request.degree() + " in " + request.fieldOfStudy() + " from " + request.institution(),
                com.eqms.util.AuditChanges.diff(null, toEducationResponse(education)));

        return toEducationResponse(education);
    }

    @Transactional
    public EducationResponse updateEducation(UUID userId, UUID educationId, EducationRequest request) {
        UserEducation education = requireEducation(userId, educationId);
        UserAccount user = education.getUser();

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        compareField(changes, "degree", education.getDegree(), request.degree());
        compareField(changes, "fieldOfStudy", education.getFieldOfStudy(), request.fieldOfStudy());
        compareField(changes, "institution", education.getInstitution(), request.institution());
        compareField(changes, "graduationYear", education.getGraduationYear(), blankToNull(request.graduationYear()));
        compareField(changes, "gpa", education.getGpa(), blankToNull(request.gpa()));

        education.setDegree(request.degree());
        education.setFieldOfStudy(request.fieldOfStudy());
        education.setInstitution(request.institution());
        education.setGraduationYear(blankToNull(request.graduationYear()));
        education.setGpa(blankToNull(request.gpa()));

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_EDUCATION_UPDATED,
                null,
                null,
                "Updated academic qualification: " + education.getDegree() + " in " + education.getFieldOfStudy(),
                changes
        );

        return toEducationResponse(education);
    }

    @Transactional
    public void deleteEducation(UUID userId, UUID educationId) {
        UserEducation education = requireEducation(userId, educationId);
        UserAccount user = education.getUser();

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_EDUCATION_DELETED,
                null,
                null,
                "Removed academic qualification: " + education.getDegree() + " in " + education.getFieldOfStudy() + " from " + education.getInstitution(),
                com.eqms.util.AuditChanges.diff(toEducationResponse(education), null));

        educationRepository.delete(education);
    }

    public List<EducationResponse> getEducations(UUID userId) {
        return educationRepository.findAllByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::toEducationResponse)
                .toList();
    }

    @Transactional
    public CertificationResponse addCertification(UUID userId, CertificationRequest request) {
        UserAccount user = requireUser(userId);
        UserCertification cert = new UserCertification();
        cert.setUser(user);
        applyCertification(cert, request);
        certificationRepository.save(cert);

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_CERTIFICATION_ADDED,
                null,
                null,
                "Added certification: " + request.name() + " issued by " + request.issuingOrg(),
                com.eqms.util.AuditChanges.diff(null, toCertificationResponse(cert)));

        return toCertificationResponse(cert);
    }

    @Transactional
    public CertificationResponse updateCertification(UUID userId, UUID certificationId, CertificationRequest request) {
        UserCertification cert = requireCertification(userId, certificationId);
        UserAccount user = cert.getUser();

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        compareField(changes, "certificationName", cert.getName(), request.name());
        compareField(changes, "issuingOrg", cert.getIssuingOrg(), request.issuingOrg());
        compareField(changes, "issueDate", cert.getIssueDate() != null ? cert.getIssueDate().toString() : null, parseDate(request.issueDate()) != null ? parseDate(request.issueDate()).toString() : null);
        compareField(changes, "expiryDate", cert.getExpiryDate() != null ? cert.getExpiryDate().toString() : null, parseDate(request.expiryDate()) != null ? parseDate(request.expiryDate()).toString() : null);

        applyCertification(cert, request);

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_CERTIFICATION_UPDATED,
                null,
                null,
                "Updated certification: " + cert.getName(),
                changes
        );

        return toCertificationResponse(cert);
    }

    public record CertificationFileDownload(byte[] content, String fileName, String contentType) {
    }

    @Transactional
    public CertificationResponse uploadCertificationFile(UUID userId, UUID certificationId, org.springframework.web.multipart.MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("File is required");
        }
        UserCertification cert = requireCertification(userId, certificationId);
        UserAccount user = cert.getUser();
        String originalName = hasText(file.getOriginalFilename()) ? file.getOriginalFilename() : "certificate";
        scanCertificationFileOrThrow(file);
        var beforeFile = toCertificationResponse(cert);
        try (var inputStream = file.getInputStream()) {
            FileStorageService.StorageWriteResult stored = fileStorageService.storeUserCertificationFile(userId, certificationId, originalName, inputStream);
            cert.setFileName(originalName);
            cert.setFileSize(file.getSize());
            cert.setFileType(file.getContentType());
            cert.setFileUrl(stored.storedPath());
            certificationRepository.save(cert);
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Failed to store certification file: " + ex.getMessage(), ex);
        }

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_CERTIFICATION_UPDATED,
                null,
                null,
                "Attached file \"" + originalName + "\" to certification: " + cert.getName(),
                com.eqms.util.AuditChanges.diff(beforeFile, toCertificationResponse(cert)));

        return toCertificationResponse(cert);
    }

    /**
     * User-uploaded certification evidence (any user's own profile) is attacker-controlled
     * content that was previously stored without any malware check -- unlike Controlled Copy
     * evidence and Publishing Template assets, which already scan before storing (see
     * {@link ClamAvScanService}). Fails closed: if scanning is enabled but the daemon is
     * unreachable, the upload is rejected rather than silently allowed through.
     */
    private void scanCertificationFileOrThrow(org.springframework.web.multipart.MultipartFile file) {
        if (!clamAvScanService.isEnabled()) {
            return;
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Failed to read certification file: " + ex.getMessage(), ex);
        }
        ClamAvScanService.ScanResult result = clamAvScanService.scan(content);
        if (!result.clean()) {
            throw new IllegalArgumentException("Certification file " + file.getOriginalFilename()
                    + " was rejected by the virus scanner"
                    + (hasText(result.signatureName()) ? " (" + result.signatureName() + ")" : ""));
        }
    }

    // writes the Audit Trail: the download of a person's certificate file is recorded (AUDIT_TRAIL_STANDARD 1.5)
    @Transactional
    public CertificationFileDownload downloadCertificationFile(UUID userId, UUID certificationId) {
        UserCertification cert = requireCertification(userId, certificationId);
        if (!hasText(cert.getFileUrl())) {
            throw new IllegalArgumentException("This certification has no attached file");
        }
        try {
            byte[] content = fileStorageService.readFile(cert.getFileUrl());
            UserAccount owner = cert.getUser();
            auditTrailService.log("USER", owner.getFullName(), owner.getId(), "USER_CERTIFICATION_FILE_DOWNLOADED", null, null,
                    "Downloaded the file of certification: " + cert.getName());
            return new CertificationFileDownload(content, cert.getFileName(), cert.getFileType());
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Failed to read certification file: " + ex.getMessage(), ex);
        }
    }

    @Transactional
    public void deleteCertification(UUID userId, UUID certificationId) {
        UserCertification cert = requireCertification(userId, certificationId);
        UserAccount user = cert.getUser();

        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                ACTION_USER_CERTIFICATION_DELETED,
                null,
                null,
                "Removed certification: " + cert.getName() + " issued by " + cert.getIssuingOrg(),
                com.eqms.util.AuditChanges.diff(toCertificationResponse(cert), null));

        certificationRepository.delete(cert);
    }

    public List<CertificationResponse> getCertifications(UUID userId) {
        return certificationRepository.findAllByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::toCertificationResponse)
                .toList();
    }

    public UserManagementResponse toResponse(UserAccount user, boolean includeDetails) {
        return toResponse(user, includeDetails, hasActiveSession(user.getId()), hasOnlineSession(user.getId()));
    }

    public UserManagementResponse toResponse(UserAccount user, boolean includeDetails, boolean inSession) {
        return toResponse(user, includeDetails, inSession, hasOnlineSession(user.getId()));
    }

    public UserManagementResponse toResponse(UserAccount user, boolean includeDetails, boolean inSession, boolean online) {
        return toResponse(user, includeDetails, inSession, online,
                batchAccessProfileNames(List.of(user.getId())).getOrDefault(user.getId(), List.of()));
    }

    /** Batches the Access Profile summary for a page of users in one query, matching the
     *  activeSessionUserIds/onlineUserIds pattern already used in getUsers() --
     *  avoids N+1 queries in the paginated list (single-item callers use the 5-arg overload below,
     *  which fetches per-user; acceptable there, they're not iterating a page). */
    private Map<UUID, List<String>> batchAccessProfileNames(List<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<String>> byUser = new java.util.LinkedHashMap<>();
        for (com.eqms.entity.UserAccessProfile a : userAccessProfileRepository.findByUserIdInOrderByAssignedAtAsc(userIds)) {
            RoleDefinition profile = a.getAccessProfile();
            if (profile == null) continue;
            byUser.computeIfAbsent(a.getUserId(), k -> new ArrayList<>()).add(profile.getName());
        }
        return byUser;
    }

    private UserManagementResponse toResponse(UserAccount user, boolean includeDetails, boolean inSession, boolean online,
            List<String> accessProfileNames) {
        return toResponse(user, includeDetails, inSession, online, accessProfileNames, null);
    }

    private UserManagementResponse toResponse(UserAccount user, boolean includeDetails, boolean inSession, boolean online,
            List<String> accessProfileNames, com.eqms.dto.user.UserActionCapabilitiesResponse capabilities) {
        List<String> permissions = permissionCodesForUser(user);
        List<EducationResponse> educations = includeDetails ? getEducations(user.getId()) : List.of();
        List<CertificationResponse> certifications = includeDetails ? getCertifications(user.getId()) : List.of();
        EducationResponse primaryEducation = educations.isEmpty() ? null : educations.get(0);

        String[] names = splitName(user.getFullName());

        return new UserManagementResponse(
                user.getId().toString(),
                user.getEmployeeCode(),
                user.getFullName(),
                user.getUsername(),
                user.getEmail(),
                user.getPhone(),
                user.getRoleName(),
                accessProfileNames,
                user.getPosition(),
                user.getBusinessUnit(),
                user.getDepartment(),
                user.getStatus() == null ? null : user.getStatus().name(),
                user.getLockedUntil() != null && user.getLockedUntil().isAfter(java.time.Instant.now()),
                inSession,
                online,
                user.getLastLoginAt() == null ? "Never" : DateTimeFormatUtils.formatDateTime(user.getLastLoginAt()),
                DateTimeFormatUtils.formatDateTime(user.getCreatedAt()),
                names[0],
                names[1],
                permissions,
                user.getAvatar(),
                requiresPasswordChange(user),
                user.isMfaEnabled(),
                user.isMfaEmailFallbackEnabled(),
                user.isMfaRememberDeviceEnabled(),
                user.isEmailNotificationsEnabled(),
                (systemConfigurationService.isMfaRequiredGlobally() || user.isMfaRequiredByAdmin()) && !user.isMfaEnabled(),
                systemConfigurationService.isMaintenanceModeEnabled(),
                DateTimeFormatUtils.formatDate(user.getDateOfBirth()),
                user.getGender(),
                user.getNationality(),
                user.getAddress(),
                user.getEmploymentType(),
                DateTimeFormatUtils.formatDate(user.getStartDate()),
                user.getManagerName(),
                user.getLanguage(),
                user.getIdNumber(),
                primaryEducation == null ? null : primaryEducation.degree(),
                primaryEducation == null ? null : primaryEducation.fieldOfStudy(),
                primaryEducation == null ? null : primaryEducation.institution(),
                primaryEducation == null ? null : primaryEducation.graduationYear(),
                primaryEducation == null ? null : primaryEducation.gpa(),
                educations,
                user.getProfessionalLevel(),
                user.getAreaOfExpertise(),
                user.getYearsOfExperience(),
                user.getPreviousEmployer(),
                certifications,
                DateTimeFormatUtils.formatDateTime(user.getPasswordChangedAt()),
                user.getSuspendReason(),
                DateTimeFormatUtils.formatDate(user.getSuspendedUntil()),
                user.getTerminationReason(),
                DateTimeFormatUtils.formatDate(user.getTerminationDate()),
                user.isMfaRequiredByAdmin(),
                capabilities,
                daysWithoutSignIn(user),
                isInactive(user),
                user.isSeniorManagement()
        );
    }

    /** Days since the last sign-in, or since the account was created when the person never signed in; only for an Active account (a suspended or terminated one cannot sign in anyway). */
    private Integer daysWithoutSignIn(UserAccount user) {
        if (user.getStatus() != UserStatus.Active) return null;
        Instant since = user.getLastLoginAt() != null ? user.getLastLoginAt() : user.getCreatedAt();
        return since == null ? null : (int) Math.max(java.time.Duration.between(since, Instant.now()).toDays(), 0);
    }

    /** SECURITY-AUTHORIZATION-REVIEW D5: a flag only, with the threshold of Configuration > Security (0 switches it off). */
    private boolean isInactive(UserAccount user) {
        Integer days = daysWithoutSignIn(user);
        int threshold = systemConfigurationService.inactiveAccountDays();
        return days != null && threshold > 0 && days >= threshold;
    }

    private boolean requiresPasswordChange(UserAccount user) {
        return user != null && (user.isMustChangePassword() || systemConfigurationService.isPasswordExpired(user));
    }

    private Specification<UserAccount> buildSpecification(
            String search,
            String role,
            String status,
            String online,
            String businessUnit,
            String department,
            String position,
            String dateFrom,
            String dateTo,
            String suspendFrom,
            String suspendTo,
            String terminateFrom,
            String terminateTo,
            boolean includeTerminated
    ) {
        return (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new ArrayList<>();
            if (search != null && !search.isBlank()) {
                String q = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(com.eqms.util.SearchBreadth.shownOnly() ? cb.or(
                        com.eqms.util.SearchText.like(cb, root.get("fullName"), q),
                        com.eqms.util.SearchText.like(cb, root.get("employeeCode"), q)
                ) : cb.or(
                        com.eqms.util.SearchText.like(cb, root.get("fullName"), q),
                        com.eqms.util.SearchText.like(cb, root.get("username"), q),
                        com.eqms.util.SearchText.like(cb, root.get("email"), q),
                        com.eqms.util.SearchText.like(cb, root.get("employeeCode"), q)
                ));
            }
            // "role" here is really an Access Profile filter -- app_users.role_name is a retired,
            // free-text legacy label (see V280__retire_role_name_as_entitlement_source.sql) and is
            // never matched against. The query-param name is kept as "role" to avoid an unrelated
            // FE/URL contract change; its value is either the sentinel ACCESS_PROFILE_FILTER_UNASSIGNED
            // or a real access_profile_id (UUID).
            if (role != null && !role.isBlank() && !"All".equalsIgnoreCase(role)) {
                jakarta.persistence.criteria.Subquery<UUID> profileMembership = query.subquery(UUID.class);
                jakarta.persistence.criteria.Root<UserAccessProfile> uap = profileMembership.from(UserAccessProfile.class);
                profileMembership.select(uap.get("userId"));
                if (ACCESS_PROFILE_FILTER_UNASSIGNED.equalsIgnoreCase(role)) {
                    profileMembership.where(cb.equal(uap.get("userId"), root.get("id")));
                    predicates.add(cb.not(cb.exists(profileMembership)));
                } else {
                    UUID profileId = parseUuid(role);
                    if (profileId != null) {
                        profileMembership.where(
                                cb.equal(uap.get("userId"), root.get("id")),
                                cb.equal(uap.get("accessProfileId"), profileId)
                        );
                        predicates.add(cb.exists(profileMembership));
                    }
                }
            }
            if (status != null && !status.isBlank() && !"All".equalsIgnoreCase(status)) {
                predicates.add(cb.equal(root.get("status"), UserStatus.valueOf(status)));
            }
            if (online != null && (online.equalsIgnoreCase("online") || online.equalsIgnoreCase("offline"))) {
                Instant now = Instant.now();
                jakarta.persistence.criteria.Subquery<UUID> onlineSession = query.subquery(UUID.class);
                jakarta.persistence.criteria.Root<AuthSession> session = onlineSession.from(AuthSession.class);
                onlineSession.select(session.get("user").get("id"));
                onlineSession.where(
                        cb.equal(session.get("user").get("id"), root.get("id")),
                        cb.isNull(session.get("revokedAt")),
                        cb.equal(session.get("status"), AuthSession.SessionStatus.ACTIVE),
                        cb.greaterThan(session.get("expiresAt"), now),
                        cb.greaterThan(session.get("lastActivityAt"), now.minus(java.time.Duration.ofMinutes(5)))
                );
                predicates.add(online.equalsIgnoreCase("online") ? cb.exists(onlineSession) : cb.not(cb.exists(onlineSession)));
            }
            if (businessUnit != null && !businessUnit.isBlank() && !"All".equalsIgnoreCase(businessUnit)) {
                predicates.add(cb.equal(root.get("businessUnit"), businessUnit));
            }
            if (department != null && !department.isBlank() && !"All".equalsIgnoreCase(department)) {
                predicates.add(cb.equal(root.get("department"), department));
            }
            if (position != null && !position.isBlank() && !"All".equalsIgnoreCase(position)) {
                predicates.add(cb.equal(root.get("position"), position));
            }
            if (dateFrom != null && !dateFrom.isBlank()) {
                LocalDate parsed = parseDate(dateFrom);
                if (parsed != null) {
                    predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), parsed.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
                }
            }
            if (dateTo != null && !dateTo.isBlank()) {
                LocalDate parsed = parseDate(dateTo);
                if (parsed != null) {
                    predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), parsed.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).minusNanos(1).toInstant()));
                }
            }
            if (suspendFrom != null && !suspendFrom.isBlank()) {
                LocalDate parsed = parseDate(suspendFrom);
                if (parsed != null) {
                    predicates.add(cb.greaterThanOrEqualTo(root.get("suspendedUntil"), parsed));
                }
            }
            if (suspendTo != null && !suspendTo.isBlank()) {
                LocalDate parsed = parseDate(suspendTo);
                if (parsed != null) {
                    predicates.add(cb.lessThanOrEqualTo(root.get("suspendedUntil"), parsed));
                }
            }
            if (terminateFrom != null && !terminateFrom.isBlank()) {
                LocalDate parsed = parseDate(terminateFrom);
                if (parsed != null) {
                    predicates.add(cb.greaterThanOrEqualTo(root.get("terminationDate"), parsed));
                }
            }
            if (terminateTo != null && !terminateTo.isBlank()) {
                LocalDate parsed = parseDate(terminateTo);
                if (parsed != null) {
                    predicates.add(cb.lessThanOrEqualTo(root.get("terminationDate"), parsed));
                }
            }
            boolean requestingTerminated = status != null && status.equalsIgnoreCase(UserStatus.Terminated.name());
            if (!includeTerminated && !requestingTerminated) {
                predicates.add(cb.notEqual(root.get("status"), UserStatus.Terminated));
            }
            // The reserved SYSTEM actor (V413) is never a manageable person -- keep it out of the
            // User Management list and its CSV export. It still appears in the Audit Trail's own
            // "User" filter (a different query) so automated actions stay filterable.
            predicates.add(cb.notEqual(root.get("id"), SystemActorProvider.SYSTEM_ACTOR_ID));
            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };
    }

    private String resolveSortProperty(String sortBy) {
        if (sortBy == null || sortBy.isBlank()) {
            return "employeeCode";
        }
        return switch (sortBy) {
            case "employeeCode" -> "employeeCode";
            case "fullName" -> "fullName";
            case "username" -> "username";
            case "email" -> "email";
            case "phone" -> "phone";
            case "role" -> "roleName";
            case "position" -> "position";
            case "businessUnit" -> "businessUnit";
            case "department" -> "department";
            case "status" -> "status";
            case "suspendedUntil" -> "suspendedUntil";
            case "terminationDate" -> "terminationDate";
            case "lastLogin" -> "lastLoginAt";
            case "createdDate" -> "createdAt";
            case "lastUpdated", "updatedAt" -> "updatedAt";
            default -> "employeeCode";
        };
    }

    private void validateUniqueOnCreate(String employeeCode, String username, String email) {
        if (employeeCode != null && userRepository.findByEmployeeCode(employeeCode).isPresent()) {
            throw new IllegalArgumentException("Employee ID already exists");
        }
        if (userRepository.findByUsername(username).isPresent()) {
            throw new IllegalArgumentException("Username already exists");
        }
        if (userRepository.findByEmail(email).isPresent()) {
            throw new IllegalArgumentException("Email already exists");
        }
    }

    private void validateUniqueOnUpdate(UserAccount current, String employeeCode, String username, String email) {
        if (employeeCode != null && !employeeCode.equals(current.getEmployeeCode())) {
            userRepository.findByEmployeeCode(employeeCode).ifPresent(found -> {
                if (!found.getId().equals(current.getId())) {
                    throw new IllegalArgumentException("Employee ID already exists");
                }
            });
        }
        if (username != null && !username.equals(current.getUsername())) {
            userRepository.findByUsername(username).ifPresent(found -> {
                if (!found.getId().equals(current.getId())) {
                    throw new IllegalArgumentException("Username already exists");
                }
            });
        }
        if (email != null && !email.equals(current.getEmail())) {
            userRepository.findByEmail(email).ifPresent(found -> {
                if (!found.getId().equals(current.getId())) {
                    throw new IllegalArgumentException("Email already exists");
                }
            });
        }
    }

    /** Resolves and validates the Access Profile IDs picked on the Add User form. Unknown IDs are
     *  rejected outright (never silently dropped -- a silently-dropped ID is exactly how the
     *  create-user flow ended up granting zero Access Profiles to new users before this fix).
     *  Inactive profiles are rejected too: assigning one is meaningless and almost certainly a
     *  stale UI selection. */
    private List<RoleDefinition> resolveAccessProfiles(List<String> accessProfileIds) {
        if (accessProfileIds == null || accessProfileIds.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = accessProfileIds.stream()
                .filter(id -> id != null && !id.isBlank())
                .map(String::trim)
                .distinct()
                .map(id -> {
                    UUID parsed = parseUuid(id);
                    if (parsed == null) {
                        throw new IllegalArgumentException("Invalid Access Profile id");
                    }
                    return parsed;
                })
                .toList();
        List<RoleDefinition> profiles = roleRepository.findAllById(ids);
        if (profiles.size() != ids.size()) {
            throw new IllegalArgumentException("One or more selected Access Profiles could not be found");
        }
        List<RoleDefinition> inactive = profiles.stream().filter(p -> !p.isActive()).toList();
        if (!inactive.isEmpty()) {
            throw new IllegalArgumentException("Cannot assign an inactive Access Profile: "
                    + inactive.stream().map(RoleDefinition::getName).collect(java.util.stream.Collectors.joining(", ")));
        }
        return profiles;
    }

    /** Server-side re-check of the SoD combination the FE's useSodAccessProfileCheck/
     *  SodViolationPanel already validated in real time -- never trust that alone (display hint
     *  only, per the same principle applied to every other FE capability check in this codebase). */
    private void requireNoBlockingSodCombination(List<RoleDefinition> accessProfiles) {
        if (accessProfiles.size() < 2) {
            return; // A single profile can't create a *combination* conflict at creation time.
        }
        List<UUID> ids = accessProfiles.stream().map(RoleDefinition::getId).toList();
        List<com.eqms.dto.user.SodProfileCombinationViolationResponse> violations =
                sodConstraintService.checkAccessProfileCombination(ids);
        List<com.eqms.dto.user.SodProfileCombinationViolationResponse> blocking = violations.stream()
                .filter(v -> "BLOCK".equalsIgnoreCase(v.severity()))
                .toList();
        if (!blocking.isEmpty()) {
            String detail = blocking.stream()
                    .map(v -> v.constraintName() + ": " + v.permissionNameA() + " vs " + v.permissionNameB())
                    .collect(java.util.stream.Collectors.joining("; "));
            throw new IllegalArgumentException(
                    "Selected Access Profiles create a blocked Segregation of Duties conflict — " + detail);
        }
    }

    private void assignInitialAccessProfiles(UserAccount user, List<RoleDefinition> accessProfiles, UserAccount actor) {
        if (accessProfiles.isEmpty()) {
            return;
        }
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        for (RoleDefinition profile : accessProfiles) {
            com.eqms.entity.UserAccessProfile assignment = new com.eqms.entity.UserAccessProfile();
            assignment.setUserId(user.getId());
            assignment.setAccessProfileId(profile.getId());
            assignment.setAssignedBy(actor);
            userAccessProfileRepository.save(assignment);
            changes.add(new AuditTrailChangeResponse("Access Profile Assigned", null, profile.getName()));
        }
        permissionEvaluationService.clearCache();
        auditTrailService.log(
                "USER",
                user.getFullName(),
                user.getId(),
                "USER_ACCESS_PROFILES_ASSIGNED",
                null,
                null,
                "Assigned initial Access Profile(s) at creation: "
                        + accessProfiles.stream().map(RoleDefinition::getName).collect(java.util.stream.Collectors.joining(", ")),
                changes
        );
    }

    private void applyCreateOrUpdate(UserAccount user, CreateUserRequest request) {
        user.setEmployeeCode(normalizeRequired(request.employeeCode(), "Employee ID"));
        user.setUsername(normalizeRequired(request.username(), "Username"));
        user.setFullName(normalizeRequired(request.fullName(), "Full Name"));
        user.setEmail(normalizeRequired(request.email(), "Email"));
        user.setPhone(normalizePhone(request.phone()));
        user.setRoleName(LEGACY_ROLE_NAME_MARKER);
        user.setBusinessUnit(requireBusinessUnit(request.businessUnit()));
        user.setDepartment(resolveDepartment(request.businessUnit(), request.department(), request.position()));
        syncDepartmentId(user);
        user.setPosition(requirePosition(request.businessUnit(), request.department(), request.position()));
        user.setStatus(requireStatus(request.status()));
        user.setDateOfBirth(parseDateStrictOptional(request.dateOfBirth(), "Date of Birth", false));
        user.setGender(blankToNull(request.gender()));
        user.setNationality(blankToNull(request.nationality()));
        user.setAddress(blankToNull(request.address()));
        user.setEmploymentType(requireEmploymentType(request.employmentType()));
        user.setStartDate(parseDateStrictOptional(request.startDate(), "Start Date", true));
        user.setManagerName(blankToNull(request.managerName()));
        user.setLanguage(requireLanguageIfProvided(request.language()));
        user.setIdNumber(blankToNull(request.idNumber()));
        user.setProfessionalLevel(blankToNull(request.professionalLevel()));
        user.setAreaOfExpertise(blankToNull(request.areaOfExpertise()));
        user.setYearsOfExperience(blankToNull(request.yearsOfExperience()));
        user.setPreviousEmployer(blankToNull(request.previousEmployer()));
        user.setMfaRequiredByAdmin(Boolean.TRUE.equals(request.mfaRequiredByAdmin()));
        user.setSeniorManagement(Boolean.TRUE.equals(request.seniorManagement()));
    }

    private void applyUpdate(UserAccount user, UpdateUserRequest request) {
        if (request.status() != null && requireStatus(request.status()) != UserStatus.Active)
            emergencyAccountChangeGuard.requireMayDeactivate(user.getId());
        if (request.employeeCode() != null) user.setEmployeeCode(normalizeRequired(request.employeeCode(), "Employee ID"));
        if (request.username() != null) user.setUsername(normalizeRequired(request.username(), "Username"));
        if (request.fullName() != null) user.setFullName(normalizeRequired(request.fullName(), "Full Name"));
        if (request.email() != null) user.setEmail(normalizeRequired(request.email(), "Email"));
        if (request.phone() != null) user.setPhone(normalizePhone(request.phone()));
        if (request.businessUnit() != null) user.setBusinessUnit(requireBusinessUnit(request.businessUnit()));
        if (request.department() != null) {
            user.setDepartment(resolveDepartment(request.businessUnit() != null ? request.businessUnit() : user.getBusinessUnit(), request.department(),
                    request.position() != null ? request.position() : user.getPosition()));
            syncDepartmentId(user);
        }
        if (request.position() != null) user.setPosition(requirePosition(
                request.businessUnit() != null ? request.businessUnit() : user.getBusinessUnit(),
                request.department() != null ? request.department() : user.getDepartment(),
                request.position()
        ));
        if (request.status() != null) user.setStatus(requireStatus(request.status()));
        if (request.dateOfBirth() != null) user.setDateOfBirth(parseDateStrictOptional(request.dateOfBirth(), "Date of Birth", false));
        if (request.gender() != null) user.setGender(blankToNull(request.gender()));
        if (request.nationality() != null) user.setNationality(blankToNull(request.nationality()));
        if (request.address() != null) user.setAddress(blankToNull(request.address()));
        if (request.employmentType() != null) user.setEmploymentType(requireEmploymentType(request.employmentType()));
        if (request.startDate() != null) user.setStartDate(parseDateStrictOptional(request.startDate(), "Start Date", true));
        if (request.managerName() != null) user.setManagerName(blankToNull(request.managerName()));
        if (request.language() != null) user.setLanguage(requireLanguageIfProvided(request.language()));
        if (request.idNumber() != null) user.setIdNumber(blankToNull(request.idNumber()));
        if (request.professionalLevel() != null) user.setProfessionalLevel(blankToNull(request.professionalLevel()));
        if (request.areaOfExpertise() != null) user.setAreaOfExpertise(blankToNull(request.areaOfExpertise()));
        if (request.yearsOfExperience() != null) user.setYearsOfExperience(blankToNull(request.yearsOfExperience()));
        if (request.previousEmployer() != null) user.setPreviousEmployer(blankToNull(request.previousEmployer()));
        if (request.avatar() != null) user.setAvatar(blankToNull(request.avatar()));
        if (request.mfaRequiredByAdmin() != null) {
            user.setMfaRequiredByAdmin(request.mfaRequiredByAdmin());
        }
        if (request.seniorManagement() != null) user.setSeniorManagement(request.seniorManagement());
    }

    private void validateCreateRequest(CreateUserRequest request) {
        normalizeRequired(request.employeeCode(), "Employee ID");
        normalizeRequired(request.username(), "Username");
        normalizeRequired(request.fullName(), "Full Name");
        normalizeRequired(request.email(), "Email");
        validatePhone(request.phone());
        requireBusinessUnit(request.businessUnit());
        resolveDepartment(request.businessUnit(), request.department(), request.position());
        requirePosition(request.businessUnit(), request.department(), request.position());
        requireStatus(request.status());
        validateDateOfBirth(request.dateOfBirth());
        // SOP.0003 5.1: the start date is what tells Training Management that an employee is new
        if (request.startDate() == null || request.startDate().isBlank()) throw new IllegalArgumentException("Start Date is required");
        validateStartDate(request.startDate());
        validateGenderIfProvided(request.gender());
        requireEmploymentType(request.employmentType());
        requireLanguageIfProvided(request.language());
    }

    private void validateUpdateRequest(UserAccount current, UpdateUserRequest request) {
        if (request.employeeCode() != null) {
            normalizeRequired(request.employeeCode(), "Employee ID");
        }
        if (request.username() != null) {
            normalizeRequired(request.username(), "Username");
        }
        if (request.fullName() != null) {
            normalizeRequired(request.fullName(), "Full Name");
        }
        if (request.email() != null) {
            normalizeRequired(request.email(), "Email");
        }
        if (request.phone() != null) {
            validatePhone(request.phone());
        }

        // Only re-validate the Business Unit / Department / Position hierarchy when the request
        // actually touches one of those fields. Re-checking the user's existing (unchanged) values
        // on every save would block unrelated edits (e.g. email) whenever a dictionary entry was
        // later renamed or removed — the stored value was valid when it was assigned.
        if (request.businessUnit() != null || request.department() != null || request.position() != null) {
            String effectiveBusinessUnit = request.businessUnit() != null ? normalizeOptional(request.businessUnit()) : current.getBusinessUnit();
            String effectiveDepartment = request.department() != null ? normalizeOptional(request.department()) : current.getDepartment();
            String effectivePosition = request.position() != null ? normalizeOptional(request.position()) : current.getPosition();
            validateHierarchy(effectiveBusinessUnit, effectiveDepartment, effectivePosition);
        }

        if (request.status() != null) {
            requireStatus(request.status());
        }
        if (request.dateOfBirth() != null) {
            validateDateOfBirth(request.dateOfBirth());
        }
        if (request.gender() != null) {
            validateGenderIfProvided(request.gender());
        }
        if (request.employmentType() != null) {
            requireEmploymentType(request.employmentType());
        }
        if (request.startDate() != null) {
            validateStartDate(request.startDate());
        }
        if (request.language() != null) {
            requireLanguageIfProvided(request.language());
        }
    }

    private UserAccount requireUser(UUID id) {
        if (SystemActorProvider.SYSTEM_ACTOR_ID.equals(id)) {
            // The reserved SYSTEM actor (V413) is not a manageable person: it must never be
            // viewed/edited/suspended/deleted/re-activated through User Management. Deleting it
            // would break every automated job that attributes its audit entry to "system".
            throw new IllegalArgumentException("The reserved system account cannot be managed.");
        }
        return userRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private UserEducation requireEducation(UUID userId, UUID educationId) {
        UserEducation education = educationRepository.findById(educationId)
                .orElseThrow(() -> new IllegalArgumentException("Education not found"));
        if (!education.getUser().getId().equals(userId)) {
            throw new UnauthorizedException("Education does not belong to current user");
        }
        return education;
    }

    private UserCertification requireCertification(UUID userId, UUID certificationId) {
        UserCertification cert = certificationRepository.findById(certificationId)
                .orElseThrow(() -> new IllegalArgumentException("Certification not found"));
        if (!cert.getUser().getId().equals(userId)) {
            throw new UnauthorizedException("Certification does not belong to current user");
        }
        return cert;
    }

    /** app_users.role_name is not an entitlement source — resolve via the user's Access Profile. */
    private List<String> permissionCodesForUser(UserAccount user) {
        return permissionEvaluationService.getPermissionCodes(user)
                .stream()
                .sorted(String::compareToIgnoreCase)
                .toList();
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private DocumentWorkflowSetting requireDocumentWorkflowSetting() {
        return documentWorkflowSettingRepository.findFirstByOrderByIdAsc()
                .orElseGet(() -> {
                    DocumentWorkflowSetting setting = new DocumentWorkflowSetting();
                    return documentWorkflowSettingRepository.save(setting);
                });
    }

    private String slugify(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        return value.trim()
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
    }

    private void revokeAllSessions(UUID userId) {
        sessionRepository.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(userId)
                .forEach(session -> {
                    session.setRevokedAt(Instant.now());
                    session.setCurrentSession(false);
                    session.setStatus(AuthSession.SessionStatus.REVOKED);
                });
    }

    private boolean hasActiveSession(UUID userId) {
        return sessionRepository.existsByUserIdAndRevokedAtIsNullAndStatusAndExpiresAtAfter(
                userId,
                AuthSession.SessionStatus.ACTIVE,
                Instant.now()
        );
    }

    private Set<UUID> activeSessionUserIds(List<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Set.of();
        }
        return sessionRepository.findAllByUserIdInAndRevokedAtIsNullAndStatusAndExpiresAtAfter(
                        userIds,
                        AuthSession.SessionStatus.ACTIVE,
                        Instant.now()
                ).stream()
                .map(session -> session.getUser() == null ? null : session.getUser().getId())
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
    }

    /** A browser refreshes its authenticated session every 30 seconds. Five minutes tolerates
     * brief network interruptions without treating an idle but open session as permanently online. */
    private boolean hasOnlineSession(UUID userId) {
        Instant now = Instant.now();
        return sessionRepository.existsByUserIdAndRevokedAtIsNullAndStatusAndExpiresAtAfterAndLastActivityAtAfter(
                userId, AuthSession.SessionStatus.ACTIVE, now, now.minus(java.time.Duration.ofMinutes(5)));
    }

    private Set<UUID> onlineSessionUserIds(List<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Set.of();
        }
        Instant now = Instant.now();
        return sessionRepository.findAllByUserIdInAndRevokedAtIsNullAndStatusAndExpiresAtAfterAndLastActivityAtAfter(
                        userIds, AuthSession.SessionStatus.ACTIVE, now, now.minus(java.time.Duration.ofMinutes(5)))
                .stream()
                .map(session -> session.getUser() == null ? null : session.getUser().getId())
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
    }

    private void applyCertification(UserCertification cert, CertificationRequest request) {
        cert.setName(request.name());
        cert.setIssuingOrg(request.issuingOrg());
        cert.setIssueDate(parseDateStrictOptional(request.issueDate(), "Issue Date", false));
        cert.setExpiryDate(parseDateStrictOptional(request.expiryDate(), "Expiry Date", false));
        cert.setFileName(blankToNull(request.fileName()));
        cert.setFileSize(request.fileSize());
        cert.setFileType(blankToNull(request.fileType()));
        cert.setFileUrl(blankToNull(request.fileUrl()));
    }

    private EducationResponse primaryEducation(UserAccount user) {
        return educationRepository.findAllByUserIdOrderByCreatedAtDesc(user.getId()).stream().findFirst().map(this::toEducationResponse).orElse(null);
    }

    private void syncPrimaryEducation(UserAccount user, String degree, String fieldOfStudy, String institution, String graduationYear, String gpa) {
        boolean hasEducation = (degree != null && !degree.isBlank())
                || (fieldOfStudy != null && !fieldOfStudy.isBlank())
                || (institution != null && !institution.isBlank())
                || (graduationYear != null && !graduationYear.isBlank())
                || (gpa != null && !gpa.isBlank());

        if (!hasEducation) {
            return;
        }

        List<UserEducation> existing = educationRepository.findAllByUserIdOrderByCreatedAtDesc(user.getId());
        UserEducation education = existing.isEmpty() ? new UserEducation() : existing.get(0);
        education.setUser(user);
        education.setDegree(blankToNull(degree));
        education.setFieldOfStudy(blankToNull(fieldOfStudy));
        education.setInstitution(blankToNull(institution));
        education.setGraduationYear(blankToNull(graduationYear));
        education.setGpa(blankToNull(gpa));
        educationRepository.save(education);
    }

    private EducationResponse toEducationResponse(UserEducation education) {
        return new EducationResponse(
                education.getId().toString(),
                education.getDegree(),
                education.getFieldOfStudy(),
                education.getInstitution(),
                education.getGraduationYear(),
                education.getGpa()
        );
    }

    private CertificationResponse toCertificationResponse(UserCertification cert) {
        return new CertificationResponse(
                cert.getId().toString(),
                cert.getName(),
                cert.getIssuingOrg(),
                DateTimeFormatUtils.formatDate(cert.getIssueDate()),
                DateTimeFormatUtils.formatDate(cert.getExpiryDate()),
                cert.getFileName(),
                cert.getFileSize(),
                cert.getFileType(),
                cert.getFileUrl()
        );
    }

    private String generatePassword(UserAccount targetUser) {
        // Retry until the candidate also satisfies the optional rules (repeats, sequences, user info, ...)
        // so a generated password is never rejected by the current policy.
        for (int attempt = 0; attempt < 50; attempt++) {
            String candidate = generatePasswordCandidate();
            try {
                systemConfigurationService.validatePasswordPolicy(candidate, targetUser);
                return candidate;
            } catch (IllegalArgumentException ignored) {
                // try again
            }
        }
        throw new IllegalStateException("Unable to generate a password that satisfies the current password policy");
    }

    private String generatePasswordCandidate() {
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        int minLength = security != null ? security.path("passwordMinLength").asInt(12) : 12;
        if (minLength < 8) minLength = 8;

        String uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        String lowercase = "abcdefghijklmnopqrstuvwxyz";
        String numbers = "0123456789";
        String special = "@#$%&*!?";
        String all = uppercase + lowercase + numbers + special;
        java.security.SecureRandom random = new java.security.SecureRandom();
        StringBuilder password = new StringBuilder();
        password.append(uppercase.charAt(random.nextInt(uppercase.length())));
        password.append(lowercase.charAt(random.nextInt(lowercase.length())));
        password.append(numbers.charAt(random.nextInt(numbers.length())));
        password.append(special.charAt(random.nextInt(special.length())));
        while (password.length() < minLength) {
            password.append(all.charAt(random.nextInt(all.length())));
        }
        return password.toString().chars()
                .mapToObj(c -> String.valueOf((char) c))
                .collect(Collectors.collectingAndThen(Collectors.toList(), list -> {
                    java.util.Collections.shuffle(list);
                    return String.join("", list);
                }));
    }

    private LocalDate parseDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return parseFlexibleLocalDate(value);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    private LocalDate parseDateStrictOptional(String value, String fieldName, boolean disallowFuture) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            LocalDate parsed = parseFlexibleLocalDate(value);
            if (disallowFuture && parsed.isAfter(LocalDate.now())) {
                throw new IllegalArgumentException(fieldName + " cannot be in the future");
            }
            return parsed;
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException(fieldName + " is invalid");
        }
    }

    private LocalDate parseFlexibleLocalDate(String value) {
        String normalized = value.trim();
        String datePart = normalized.contains("T")
                ? normalized.substring(0, 10)
                : normalized.split("\\s+")[0];
        if (datePart.matches("^\\d{4}-\\d{2}-\\d{2}$")) {
            return LocalDate.parse(datePart);
        }
        if (datePart.matches("^\\d{2}/\\d{2}/\\d{4}$")) {
            return LocalDate.parse(datePart, DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        }
        return LocalDate.parse(datePart);
    }

    private void validateDateOfBirth(String value) {
        parseDateStrictOptional(value, "Date of Birth", true);
    }

    private void validateStartDate(String value) {
        parseDateStrictOptional(value, "Start Date", true);
    }

    private void validatePhone(String value) {
        if (value == null || value.isBlank()) {
            return;
        }
        if (!value.trim().matches("^\\d{7,15}$")) {
            throw new IllegalArgumentException("Invalid phone number");
        }
    }

    private String normalizePhone(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String normalized = value.trim();
        if (!normalized.matches("^\\d{7,15}$")) {
            throw new IllegalArgumentException("Invalid phone number");
        }
        return normalized;
    }

    private String normalizeOptional(String value) {
        return blankToNull(value);
    }

    private String normalizeRequired(String value, String fieldName) {
        String normalized = blankToNull(value);
        if (normalized == null) {
            throw new IllegalArgumentException(fieldName + " is required");
        }
        return normalized;
    }

    private UserStatus requireStatus(String value) {
        String normalized = normalizeRequired(value, "Status");
        try {
            return UserStatus.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Invalid status");
        }
    }

    private String requireBusinessUnit(String value) {
        String normalized = normalizeRequired(value, "Business Unit");
        return businessUnitRepository.findByNameIgnoreCase(normalized)
                .or(() -> businessUnitRepository.findByCodeIgnoreCase(normalized))
                .map(BusinessUnit::getName)
                .orElseThrow(() -> new IllegalArgumentException("Invalid business unit"));
    }

    /** Keeps the Department foreign key in step with the validated Department name just stored on the user. */
    private void syncDepartmentId(UserAccount user) {
        user.setDepartmentId(user.getDepartment() == null ? null
                : departmentRepository.findByNameIgnoreCase(user.getDepartment()).map(Department::getId).orElse(null));
    }

    /** The department of an account. Blank is allowed only for a senior management position that has no department (a director), in the same business unit. */
    private String resolveDepartment(String businessUnitValue, String departmentValue, String positionValue) {
        if (departmentValue != null && !departmentValue.isBlank()) return requireDepartment(businessUnitValue, departmentValue);
        if (positionValue == null || positionValue.isBlank()) throw new IllegalArgumentException("Department is required");
        Position position = positionRepository.findByNameIgnoreCase(positionValue.trim())
                .or(() -> positionRepository.findByCodeIgnoreCase(positionValue.trim()))
                .orElseThrow(() -> new IllegalArgumentException("Invalid position"));
        if (position.getDepartment() != null || !position.isSeniorManagement()) throw new IllegalArgumentException("Department is required");
        requireBusinessUnit(businessUnitValue);
        return null;
    }

    private String requireDepartment(String businessUnitValue, String value) {
        String normalized = normalizeRequired(value, "Department");
        Department department = departmentRepository.findByNameIgnoreCase(normalized)
                .or(() -> departmentRepository.findByCodeIgnoreCase(normalized))
                .orElseThrow(() -> new IllegalArgumentException("Invalid department"));
        String effectiveBusinessUnit = requireBusinessUnit(businessUnitValue);
        if (department.getBusinessUnit() == null || department.getBusinessUnit().getName() == null
                || !effectiveBusinessUnit.equalsIgnoreCase(department.getBusinessUnit().getName())) {
            throw new IllegalArgumentException("Department does not belong to selected Business Unit");
        }
        return department.getName();
    }

    private String requirePosition(String businessUnitValue, String departmentValue, String value) {
        String normalized = normalizeRequired(value, "Position");
        Position position = positionRepository.findByNameIgnoreCase(normalized)
                .or(() -> positionRepository.findByCodeIgnoreCase(normalized))
                .orElseThrow(() -> new IllegalArgumentException("Invalid position"));
        String effectiveBusinessUnit = requireBusinessUnit(businessUnitValue);
        String effectiveDepartment = resolveDepartment(businessUnitValue, departmentValue, value);
        boolean departmentMatches = effectiveDepartment == null
                ? position.getDepartment() == null
                : position.getDepartment() != null && position.getDepartment().getName() != null && effectiveDepartment.equalsIgnoreCase(position.getDepartment().getName());
        if (position.getBusinessUnit() == null || position.getBusinessUnit().getName() == null
                || !effectiveBusinessUnit.equalsIgnoreCase(position.getBusinessUnit().getName())
                || !departmentMatches) {
            throw new IllegalArgumentException("Position does not match selected Business Unit / Department");
        }
        return position.getName();
    }

    private String requireEmploymentType(String value) {
        String normalized = normalizeRequired(value, "Employment Type");
        List<String> allowed = List.of("Full-time", "Part-time", "Contract", "Intern");
        if (allowed.stream().noneMatch(item -> item.equalsIgnoreCase(normalized))) {
            throw new IllegalArgumentException("Invalid employment type");
        }
        return allowed.stream()
                .filter(item -> item.equalsIgnoreCase(normalized))
                .findFirst()
                .orElse(normalized);
    }

    private String requireLanguageIfProvided(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String normalized = value.trim();
        return userLanguageRepository.findByCodeIgnoreCase(normalized)
                .map(UserLanguage::getName)
                .or(() -> userLanguageRepository.findAllByActiveTrueOrderBySortOrderAscNameAsc()
                        .stream()
                        .filter(language -> language.getName() != null && language.getName().equalsIgnoreCase(normalized))
                        .findFirst()
                        .map(UserLanguage::getName))
                .orElseThrow(() -> new IllegalArgumentException("Invalid language"));
    }

    private void validateGenderIfProvided(String value) {
        if (value == null || value.isBlank()) {
            return;
        }
        List<String> allowed = List.of("Male", "Female", "Other");
        if (allowed.stream().noneMatch(item -> item.equalsIgnoreCase(value.trim()))) {
            throw new IllegalArgumentException("Invalid gender");
        }
    }

    private void validateHierarchy(String businessUnitValue, String departmentValue, String positionValue) {
        if (businessUnitValue == null || businessUnitValue.isBlank()) {
            throw new IllegalArgumentException("Business Unit is required");
        }
        if (positionValue == null || positionValue.isBlank()) {
            throw new IllegalArgumentException("Position is required");
        }
        requirePosition(businessUnitValue, departmentValue, positionValue);
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private UUID parseUuid(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private Map<String, Object> auditDetails(Object... keyValues) {
        Map<String, Object> details = new LinkedHashMap<>();
        for (int i = 0; i + 1 < keyValues.length; i += 2) {
            Object key = keyValues[i];
            Object value = keyValues[i + 1];
            if (key != null && value != null) {
                details.put(String.valueOf(key), value);
            }
        }
        return details;
    }

    private String[] splitName(String fullName) {
        if (fullName == null || fullName.isBlank()) {
            return new String[]{"", ""};
        }
        String[] parts = fullName.trim().split("\\s+");
        if (parts.length == 1) {
            return new String[]{parts[0], ""};
        }
        String first = parts[0];
        String last = String.join(" ", java.util.Arrays.copyOfRange(parts, 1, parts.length));
        return new String[]{first, last};
    }

    private LookupItemResponse option(String value) {
        return new LookupItemResponse(null, value, value, value, value);
    }

    private String csv(String value) {
        if (value == null) {
            return "";
        }
        String escaped = value.replace("\"", "\"\"");
        if (escaped.contains(",") || escaped.contains("\"") || escaped.contains("\n")) {
            return "\"" + escaped + "\"";
        }
        return escaped;
    }

    private String clientIp(HttpServletRequest request) {
        return request == null ? null : request.getRemoteAddr();
    }

    private String userAgent(HttpServletRequest request) {
        return request == null ? null : request.getHeader("User-Agent");
    }

    private List<AuditTrailChangeResponse> detectUserChanges(UserAccount user, UpdateUserRequest request) {
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        compareField(changes, "employeeCode", user.getEmployeeCode(), request.employeeCode());
        compareField(changes, "username", user.getUsername(), request.username());
        compareField(changes, "fullName", user.getFullName(), request.fullName());
        compareField(changes, "email", user.getEmail(), request.email());
        compareField(changes, "phone", user.getPhone(), request.phone());
        compareField(changes, "role", user.getRoleName(), request.role());
        compareField(changes, "businessUnit", user.getBusinessUnit(), blankToNull(request.businessUnit()));
        compareField(changes, "department", user.getDepartment(), blankToNull(request.department()));
        compareField(changes, "position", user.getPosition(), blankToNull(request.position()));
        if (request.seniorManagement() != null) {
            compareField(changes, "seniorManagement", user.isSeniorManagement() ? "Yes" : "No", request.seniorManagement() ? "Yes" : "No");
        }
        
        if (request.status() != null) {
            compareField(changes, "status", user.getStatus() != null ? user.getStatus().name() : null, request.status());
        }
        if (request.dateOfBirth() != null) {
            compareField(changes, "dateOfBirth", user.getDateOfBirth() != null ? user.getDateOfBirth().toString() : null, parseDate(request.dateOfBirth()) != null ? parseDate(request.dateOfBirth()).toString() : null);
        }
        compareField(changes, "gender", user.getGender(), blankToNull(request.gender()));
        compareField(changes, "nationality", user.getNationality(), blankToNull(request.nationality()));
        compareField(changes, "address", user.getAddress(), blankToNull(request.address()));
        compareField(changes, "employmentType", user.getEmploymentType(), blankToNull(request.employmentType()));
        
        if (request.startDate() != null) {
            compareField(changes, "startDate", user.getStartDate() != null ? user.getStartDate().toString() : null, parseDate(request.startDate()) != null ? parseDate(request.startDate()).toString() : null);
        }
        compareField(changes, "managerName", user.getManagerName(), blankToNull(request.managerName()));
        compareField(changes, "language", user.getLanguage(), blankToNull(request.language()));
        compareField(changes, "idNumber", user.getIdNumber(), blankToNull(request.idNumber()));
        compareField(changes, "professionalLevel", user.getProfessionalLevel(), blankToNull(request.professionalLevel()));
        compareField(changes, "areaOfExpertise", user.getAreaOfExpertise(), blankToNull(request.areaOfExpertise()));
        compareField(changes, "yearsOfExperience", user.getYearsOfExperience(), blankToNull(request.yearsOfExperience()));
        compareField(changes, "previousEmployer", user.getPreviousEmployer(), blankToNull(request.previousEmployer()));
        if (request.mfaRequiredByAdmin() != null) {
            compareField(changes, "mfaRequiredByAdmin",
                    String.valueOf(user.isMfaRequiredByAdmin()),
                    String.valueOf(request.mfaRequiredByAdmin()));
        }
        // Never log the raw base64 image payload (can be hundreds of KB) into the audit trail via
        // the generic compareField -- it would permanently duplicate the image into
        // audit_log_changes on every change and render as an unreadable wall of text in the Audit
        // Trail UI. Detect the change against the real values, but record only a redacted marker.
        String newAvatar = blankToNull(request.avatar());
        if (newAvatar != null && !java.util.Objects.equals(user.getAvatar(), newAvatar)) {
            changes.add(new AuditTrailChangeResponse("avatar",
                    user.getAvatar() == null ? "(none)" : "(previous image)",
                    "(new image)"));
        }
        return changes;
    }

    private void compareField(List<AuditTrailChangeResponse> changes, String field, String oldValue, String newValue) {
        if (newValue != null) {
            String cleanOld = oldValue == null ? "" : oldValue;
            String cleanNew = newValue;
            if (!cleanOld.equals(cleanNew)) {
                changes.add(new AuditTrailChangeResponse(field, cleanOld, cleanNew));
            }
        }
    }
}
