package com.eqms.service;

import com.eqms.util.DateTimeFormatUtils;
import com.eqms.auth.CurrentUserService;
import org.springframework.security.access.AccessDeniedException;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.dto.user.PermissionSetCapabilitiesResponse;
import com.eqms.dto.user.PermissionSetRequest;
import com.eqms.dto.user.PermissionSetResponse;
import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.Permission;
import com.eqms.entity.PermissionSet;
import com.eqms.entity.PermissionSetItem;
import com.eqms.entity.SodConstraint;
import com.eqms.entity.UserAccount;
import com.eqms.repository.AccessProfilePermissionSetRepository;
import com.eqms.repository.PermissionRepository;
import com.eqms.repository.PermissionSetItemRepository;
import com.eqms.repository.PermissionSetRepository;
import com.eqms.repository.SodConstraintRepository;
import com.eqms.repository.UserAccessProfileRepository;
import jakarta.transaction.Transactional;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;

@Service
public class PermissionSetService {

    private static final String ENTITY_TYPE = "PERMISSION_SET";
    /** Code prefix of auto-managed per-role permission sets (created/edited only via the role editor). */
    static final String MANAGED_SET_PREFIX = "ROLE_";
    private static final String VIEW_PERMISSION = "security.permission_sets.view";
    private static final String MANAGE_PERMISSION = "security.permission_sets.update";

    private final PermissionSetRepository permissionSetRepository;
    private final PermissionSetItemRepository permissionSetItemRepository;
    private final PermissionRepository permissionRepository;
    private final AccessProfilePermissionSetRepository accessProfilePermissionSetRepository;
    private final UserAccessProfileRepository userAccessProfileRepository;
    private final CurrentUserService currentUserService;
    private final AuditTrailService auditTrailService;
    private final PermissionEvaluationService permissionEvaluationService;
    private final SecurityChangeSignatureService securityChangeSignatureService;
    private final SodConstraintRepository sodConstraintRepository;
    private final EffectivePermissionService effectivePermissionService;

    public PermissionSetService(
            PermissionSetRepository permissionSetRepository,
            PermissionSetItemRepository permissionSetItemRepository,
            PermissionRepository permissionRepository,
            AccessProfilePermissionSetRepository accessProfilePermissionSetRepository,
            UserAccessProfileRepository userAccessProfileRepository,
            CurrentUserService currentUserService,
            AuditTrailService auditTrailService,
            PermissionEvaluationService permissionEvaluationService,
            SecurityChangeSignatureService securityChangeSignatureService,
            SodConstraintRepository sodConstraintRepository,
            EffectivePermissionService effectivePermissionService) {
        this.sodConstraintRepository = sodConstraintRepository;
        this.effectivePermissionService = effectivePermissionService;
        this.permissionSetRepository = permissionSetRepository;
        this.permissionSetItemRepository = permissionSetItemRepository;
        this.permissionRepository = permissionRepository;
        this.accessProfilePermissionSetRepository = accessProfilePermissionSetRepository;
        this.userAccessProfileRepository = userAccessProfileRepository;
        this.currentUserService = currentUserService;
        this.auditTrailService = auditTrailService;
        this.permissionEvaluationService = permissionEvaluationService;
        this.securityChangeSignatureService = securityChangeSignatureService;
    }

    @Transactional
    public List<PermissionSetResponse> listAll() {
        return listAll(false);
    }

    @Transactional
    public List<PermissionSetResponse> listAll(boolean includeManaged) {
        requireView();
        return permissionSetRepository.findAllByOrderByNameAsc()
                .stream()
                .filter(ps -> includeManaged || !isManagedSetCode(ps.getCode()))
                .map(this::toResponse).toList();
    }

    /**
     * Whether a set is in a list. Auto-managed per-role sets (ROLE_ prefix) are hidden from the shared list by default; in the list of one Access
     * Profile's sets only that profile's own managed set is hidden, because a managed set of another profile attached to it still grants permissions.
     */
    static boolean isListed(String code, boolean includeManaged, boolean ofOneProfile, String ownManagedCode) {
        if (includeManaged || !isManagedSetCode(code)) return true;
        return ofOneProfile && !code.equals(ownManagedCode);
    }

    /** Auto-managed per-role sets (ROLE_ prefix) are hidden from the shared list by default. */
    static boolean isManagedSetCode(String code) {
        return code != null && code.startsWith(MANAGED_SET_PREFIX);
    }

    @Transactional
    public PermissionSetResponse getById(UUID id) {
        requireView();
        return toResponse(require(id));
    }

    @Transactional
    public PermissionSetCapabilitiesResponse getCapabilities(UUID id) {
        UserAccount user = currentUserService.requireCurrentUser();
        PermissionSet ps = require(id);
        boolean canView = canView(user);
        boolean canManage = canManage(user);
        long usageCount = accessProfilePermissionSetRepository.countByPermissionSetId(id);
        return buildCapabilities(id, ps.isSystem(), ps.isActive(), usageCount, canView, canManage);
    }

    private PermissionSetCapabilitiesResponse buildCapabilities(UUID id, boolean system, boolean active,
            long usageCount, boolean canView, boolean canManage) {
        Map<String, PermissionSetCapabilitiesResponse.ActionCapability> actions = new java.util.LinkedHashMap<>();
        actions.put("view", capability(canView, VIEW_PERMISSION, "Permission set view permission required"));
        actions.put("edit", capability(canManage, MANAGE_PERMISSION, "Permission set management permission required"));
        actions.put("clone", capability(canManage, MANAGE_PERMISSION, "Permission set management permission required"));
        actions.put("toggleStatus", capability(
                canManage && !(system && active),
                MANAGE_PERMISSION,
                !canManage ? "Permission set management permission required"
                        : "System permission sets cannot be deactivated"));
        actions.put("delete", capability(
                canManage && !system && usageCount == 0,
                MANAGE_PERMISSION,
                !canManage ? "Permission set management permission required"
                        : system ? "System permission sets cannot be deleted"
                        : usageCount > 0 ? "Permission set is assigned to access profiles and cannot be deleted"
                        : null));
        return new PermissionSetCapabilitiesResponse(id, actions);
    }

    @Transactional
    public PermissionSetResponse create(PermissionSetRequest request) {
        requireManage();
        UserAccount actor = currentUserService.requireCurrentUser();
        securityChangeSignatureService.requireValidToken(actor, request.signatureToken());

        if (!StringUtils.hasText(request.name())) {
            throw new IllegalArgumentException("Permission set name is required");
        }
        if (permissionSetRepository.findByName(request.name()).isPresent()) {
            throw new IllegalArgumentException("A permission set with name \"" + request.name() + "\" already exists");
        }
        String code = StringUtils.hasText(request.code())
                ? request.code().trim().toUpperCase()
                : request.name().toUpperCase().replaceAll("[^A-Z0-9_]", "_");
        if (permissionSetRepository.findByCode(code).isPresent()) {
            throw new IllegalArgumentException("A permission set with code \"" + code + "\" already exists");
        }
        requireSetWithoutBlockingPair(request.permissionCodes(), added(request.permissionCodes(), List.of()));

        PermissionSet ps = new PermissionSet();
        ps.setName(request.name().trim());
        ps.setCode(code);
        ps.setDescription(request.description());
        ps.setActive(request.active());
        ps.setCreatedBy(actor);
        ps.setUpdatedBy(actor);
        permissionSetRepository.save(ps);

        List<String> assignedCodes = assignPermissions(ps, request.permissionCodes());

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        addChange(changes, "Name", null, ps.getName());
        addChange(changes, "Code", null, ps.getCode());
        addChange(changes, "Status", null, ps.isActive() ? "Active" : "Inactive");
        addChange(changes, "Permissions", null, formatCodes(assignedCodes));

        ElectronicSignature esig = securityChangeSignatureService.record(actor, request.signatureToken(),
                SecurityChangeSignatureService.MEANING_PERMISSION_SET_CHANGE,
                ENTITY_TYPE, ps.getId(), ps.getName(), request.reason(),
                null, formatCodes(assignedCodes));

        auditTrailService.logAs(
                actor,
                ENTITY_TYPE,
                ps.getName(),
                ps.getId(),
                "CREATED",
                null,
                "Active",
                withReason("Created permission set with " + assignedCodes.size() + " permissions", request.reason()),
                changes, esig == null ? null : esig.getId());
        permissionEvaluationService.clearCache();
        return toResponse(permissionSetRepository.findById(ps.getId()).orElseThrow());
    }

    @Transactional
    public PermissionSetResponse update(UUID id, PermissionSetRequest request) {
        requireManage();
        UserAccount actor = currentUserService.requireCurrentUser();
        securityChangeSignatureService.requireValidToken(actor, request.signatureToken());
        PermissionSet ps = require(id);
        String oldName = ps.getName();
        String oldDescription = ps.getDescription();
        boolean oldActive = ps.isActive();
        List<String> oldCodes = getPermissionCodes(id);

        if (!StringUtils.hasText(request.name())) {
            throw new IllegalArgumentException("Permission set name is required");
        }
        if (ps.isSystem() && !request.active()) {
            throw new IllegalArgumentException("System permission sets cannot be deactivated");
        }

        permissionSetRepository.findByName(request.name()).ifPresent(existing -> {
            if (!existing.getId().equals(id)) {
                throw new IllegalArgumentException("A permission set with name \"" + request.name() + "\" already exists");
            }
        });

        // what the holders of the set gain: nothing from a set that stays inactive, everything from one that is switched on again
        if (request.active()) {
            Set<String> gained = added(request.permissionCodes(), oldActive ? oldCodes : List.of());
            requireSetWithoutBlockingPair(request.permissionCodes(), gained);
            requireNoNewBlockingSodConflict(id, gained);
        }

        ps.setName(request.name().trim());
        ps.setDescription(request.description());
        ps.setActive(request.active());
        ps.setUpdatedBy(actor);

        permissionSetItemRepository.deleteAllByPermissionSet_Id(id);
        List<String> newCodes = assignPermissions(ps, request.permissionCodes());

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        addChange(changes, "Name", oldName, ps.getName());
        addChange(changes, "Description", oldDescription, ps.getDescription());
        addChange(changes, "Status", oldActive ? "Active" : "Inactive", ps.isActive() ? "Active" : "Inactive");
        addChange(changes, "Permissions", formatCodes(oldCodes), formatCodes(newCodes));

        ElectronicSignature esig = securityChangeSignatureService.record(actor, request.signatureToken(),
                SecurityChangeSignatureService.MEANING_PERMISSION_SET_CHANGE,
                ENTITY_TYPE, ps.getId(), ps.getName(), request.reason(),
                formatCodes(oldCodes), formatCodes(newCodes));

        auditTrailService.logAs(
                actor,
                ENTITY_TYPE,
                ps.getName(),
                ps.getId(),
                "UPDATED",
                oldActive ? "Active" : "Inactive",
                ps.isActive() ? "Active" : "Inactive",
                withReason("Updated permission set", request.reason()),
                changes, esig == null ? null : esig.getId());
        permissionEvaluationService.clearCache();
        return toResponse(permissionSetRepository.save(ps));
    }

    @Transactional
    public void delete(UUID id, com.eqms.dto.settings.SecurityChangeRequest sig) {
        requireManage();
        UserAccount actor = currentUserService.requireCurrentUser();
        sig = com.eqms.dto.settings.SecurityChangeRequest.orEmpty(sig);
        securityChangeSignatureService.requireValidToken(actor, sig.signatureToken());
        PermissionSet ps = require(id);
        if (ps.isSystem()) {
            throw new IllegalArgumentException("System permission sets cannot be deleted");
        }
        long usageCount = accessProfilePermissionSetRepository.countByPermissionSetId(id);
        if (usageCount > 0) {
            throw new IllegalArgumentException("Permission set is assigned to " + usageCount + " access profile(s). Deactivate it instead of deleting.");
        }
        List<String> oldCodes = getPermissionCodes(id);
        List<AuditTrailChangeResponse> changes = List.of(
                new AuditTrailChangeResponse("Name", ps.getName(), null),
                new AuditTrailChangeResponse("Code", ps.getCode(), null),
                new AuditTrailChangeResponse("Permissions", formatCodes(oldCodes), null)
        );
        ElectronicSignature esig = securityChangeSignatureService.record(actor, sig.signatureToken(),
                SecurityChangeSignatureService.MEANING_PERMISSION_SET_CHANGE,
                ENTITY_TYPE, id, ps.getName(), sig.reason(),
                formatCodes(oldCodes), null);
        auditTrailService.logAs(
                actor,
                ENTITY_TYPE,
                ps.getName(),
                ps.getId(),
                "DELETED",
                ps.isActive() ? "Active" : "Inactive",
                null,
                withReason("Deleted permission set", sig.reason()),
                changes, esig == null ? null : esig.getId());
        permissionSetRepository.delete(ps);
        permissionEvaluationService.clearCache();
    }

    @Transactional
    public List<com.eqms.dto.user.PermissionSetAssignedAccessProfileResponse> getAssignedAccessProfiles(UUID id) {
        requireView();
        require(id);
        return accessProfilePermissionSetRepository.findByPermissionSetId(id).stream()
                .map(com.eqms.entity.AccessProfilePermissionSet::getAccessProfile)
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(com.eqms.entity.RoleDefinition::getName, String.CASE_INSENSITIVE_ORDER))
                .map(profile -> new com.eqms.dto.user.PermissionSetAssignedAccessProfileResponse(
                        profile.getId(),
                        profile.getName(),
                        profile.getCode(),
                        profile.isActive(),
                        userAccessProfileRepository.countByAccessProfileId(profile.getId())))
                .toList();
    }

    /**
     * Creates an auto-managed permission set (ROLE_<profileCode>) on behalf of a role
     * orchestrator (e.g. atomic role creation). Deliberately does NOT check the
     * permission-set manage permission and does NOT consume/record an e-signature —
     * the calling orchestrator owns both, so exactly one signature covers the whole
     * role operation. Audit logging is still performed here.
     */
    public PermissionSet createManagedSet(String name, String code, List<String> codes, UserAccount actor) {
        requireSetWithoutBlockingPair(codes, added(codes, List.of()));
        String normalizedCode = code.trim().toUpperCase();
        if (permissionSetRepository.findByCode(normalizedCode).isPresent()) {
            throw new IllegalArgumentException("A permission set with code \"" + normalizedCode + "\" already exists");
        }
        PermissionSet ps = new PermissionSet();
        ps.setName(name);
        ps.setCode(normalizedCode);
        ps.setDescription("Individually picked permissions managed by the role editor.");
        ps.setActive(true);
        ps.setCreatedBy(actor);
        ps.setUpdatedBy(actor);
        permissionSetRepository.save(ps);
        List<String> assignedCodes = assignPermissions(ps, codes);
        auditTrailService.log(
                ENTITY_TYPE, ps.getName(), ps.getId(),
                "CREATED", null, "Active",
                "Created role-managed permission set with " + assignedCodes.size() + " permissions",
                List.of(new AuditTrailChangeResponse("Permissions", null, formatCodes(assignedCodes))));
        return ps;
    }

    /**
     * Replaces the items of an auto-managed set. Same no-gate/no-signature contract
     * as {@link #createManagedSet} — the orchestrator owns authorization and e-sign.
     */
    public List<String> replaceManagedSetItems(PermissionSet ps, List<String> codes, UserAccount actor) {
        List<String> oldCodes = getPermissionCodes(ps.getId());
        Set<String> gained = added(codes, oldCodes);
        requireSetWithoutBlockingPair(codes, gained);
        requireNoNewBlockingSodConflict(ps.getId(), gained);
        permissionSetItemRepository.deleteAllByPermissionSet_Id(ps.getId());
        List<String> newCodes = assignPermissions(ps, codes);
        ps.setUpdatedBy(actor);
        permissionSetRepository.save(ps);
        auditTrailService.log(
                ENTITY_TYPE, ps.getName(), ps.getId(),
                "UPDATED", "Active", "Active",
                "Replaced role-managed permissions",
                List.of(new AuditTrailChangeResponse("Permissions", formatCodes(oldCodes), formatCodes(newCodes))));
        return newCodes;
    }

    private static Set<String> added(List<String> wanted, List<String> held) {
        Set<String> added = wanted == null ? new LinkedHashSet<>() : wanted.stream().filter(StringUtils::hasText).map(String::trim)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        held.forEach(added::remove);
        return added;
    }

    /** A set that holds both sides of a blocking rule is refused even when nobody holds it yet: it could only ever hand out the conflict. */
    private void requireSetWithoutBlockingPair(List<String> codes, Set<String> added) {
        if (added.isEmpty()) return;
        Set<String> resulting = added(codes, List.of());
        sodConstraintRepository.findActiveConstraintsInvolvingAny(added).stream()
                .filter(c -> "BLOCK".equalsIgnoreCase(c.getSeverity()))
                .filter(c -> resulting.contains(c.getPermissionCodeA()) && resulting.contains(c.getPermissionCodeB()))
                .findFirst().ifPresent(rule -> {
                    throw new IllegalStateException("Cannot save this Permission Set: it holds both sides of a blocked Segregation of Duties rule — "
                            + rule.getName() + " (" + rule.getPermissionCodeA() + " + " + rule.getPermissionCodeB() + ")");
                });
    }

    /**
     * Segregation of Duties: a change of a set reaches everyone who holds an Access Profile with it, so it is refused when it would give one of them both
     * permissions of a blocking rule. A conflict the person has already is left to the Segregation of Duties scan and does not stop other edits.
     */
    private void requireNoNewBlockingSodConflict(UUID setId, Set<String> added) {
        if (added.isEmpty()) return;
        List<SodConstraint> blocking = sodConstraintRepository.findActiveConstraintsInvolvingAny(added).stream()
                .filter(c -> "BLOCK".equalsIgnoreCase(c.getSeverity()))
                .toList();
        if (blocking.isEmpty()) return;
        Map<UUID, UserAccount> holders = new java.util.LinkedHashMap<>();
        for (var link : accessProfilePermissionSetRepository.findByPermissionSetId(setId)) {
            var profile = link.getAccessProfile();
            if (profile == null || !profile.isActive()) continue;
            for (var assignment : userAccessProfileRepository.findByAccessProfileId(profile.getId())) {
                UserAccount user = assignment.getUser();
                if (user != null && user.getStatus() == com.eqms.entity.UserStatus.Active) holders.put(user.getId(), user);
            }
        }
        for (UserAccount user : holders.values()) {
            Set<String> held = effectivePermissionService.getEffectivePermissionCodes(user);
            Set<String> after = new java.util.HashSet<>(held);
            after.addAll(added);
            for (SodConstraint rule : blocking) {
                boolean already = held.contains(rule.getPermissionCodeA()) && held.contains(rule.getPermissionCodeB());
                if (!already && after.contains(rule.getPermissionCodeA()) && after.contains(rule.getPermissionCodeB())) {
                    throw new IllegalStateException("Cannot save this Permission Set: it would give " + user.getFullName()
                            + " a blocked Segregation of Duties conflict — " + rule.getName()
                            + " (" + rule.getPermissionCodeA() + " + " + rule.getPermissionCodeB() + ")");
                }
            }
        }
    }

    private List<String> assignPermissions(PermissionSet ps, List<String> codes) {
        if (codes == null || codes.isEmpty()) return List.of();
        List<String> normalizedCodes = codes.stream()
                .filter(StringUtils::hasText)
                .map(String::trim)
                .distinct()
                .toList();
        Map<String, Permission> byCode = permissionRepository.findAll().stream()
                .collect(Collectors.toMap(Permission::getCode, Function.identity(), (a, b) -> a));
        List<String> missing = normalizedCodes.stream()
                .filter(code -> !byCode.containsKey(code))
                .toList();
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("Unknown permission code(s): " + String.join(", ", missing));
        }

        Set<String> assigned = new LinkedHashSet<>();
        for (String code : normalizedCodes) {
            Permission p = byCode.get(code);
            PermissionSetItem item = new PermissionSetItem();
            item.setPermissionSet(ps);
            item.setPermission(p);
            permissionSetItemRepository.save(item);
            assigned.add(code);
        }
        return assigned.stream().sorted().toList();
    }

    private PermissionSet require(UUID id) {
        return permissionSetRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Permission set not found"));
    }

    private void requireView() {
        UserAccount user = currentUserService.requireCurrentUser();
        if (!canView(user)) {
            throw new AccessDeniedException("Permission set view permission required");
        }
    }

    private void requireManage() {
        UserAccount user = currentUserService.requireCurrentUser();
        if (!canManage(user)) {
            throw new AccessDeniedException("Permission set management permission required");
        }
    }

    private boolean canView(UserAccount user) {
        return permissionEvaluationService.hasAnyPermission(user, VIEW_PERMISSION, MANAGE_PERMISSION);
    }

    private boolean canManage(UserAccount user) {
        return permissionEvaluationService.hasPermission(user, MANAGE_PERMISSION);
    }

    private PermissionSetCapabilitiesResponse.ActionCapability capability(boolean allowed, String requiredPermission, String deniedReason) {
        return new PermissionSetCapabilitiesResponse.ActionCapability(
                allowed,
                allowed ? null : deniedReason,
                requiredPermission);
    }

    private List<String> getPermissionCodes(UUID permissionSetId) {
        return permissionSetItemRepository.findAllByPermissionSet_Id(permissionSetId).stream()
                .map(i -> i.getPermission().getCode())
                .sorted()
                .toList();
    }

    private void addChange(List<AuditTrailChangeResponse> changes, String field, String oldValue, String newValue) {
        if (!Objects.equals(oldValue, newValue)) {
            changes.add(new AuditTrailChangeResponse(field, oldValue, newValue));
        }
    }

    private String formatCodes(List<String> codes) {
        if (codes == null || codes.isEmpty()) return "";
        return codes.stream()
                .sorted(Comparator.naturalOrder())
                .collect(Collectors.joining(", "));
    }

    private PermissionSetResponse toResponse(PermissionSet ps) {
        List<PermissionSetItem> items = permissionSetItemRepository.findAllByPermissionSet_Id(ps.getId());
        List<String> codes = items.stream().map(i -> i.getPermission().getCode()).sorted().toList();
        List<String> modules = items.stream()
                .map(i -> i.getPermission().getModuleKey())
                .filter(Objects::nonNull)
                .map(com.eqms.util.ModuleKeys::canonical)
                .distinct()
                .sorted()
                .toList();
        return new PermissionSetResponse(
                ps.getId(), ps.getName(), ps.getCode(), ps.getDescription(),
                ps.isActive(), ps.isSystem(), ps.isTestData(), codes.size(), codes,
                modules, inferCategory(modules),
                ps.getCreatedAt(), ps.getUpdatedAt());
    }

    /** Category bucket derived from module coverage — single source for the list filter. */
    static String inferCategory(List<String> modules) {
        if (modules.isEmpty()) return "Uncategorized";
        if (modules.size() > 1) return "Multi-Module";
        String module = modules.get(0).toLowerCase(java.util.Locale.ROOT);
        if (module.contains("document")) return "Document Management";
        if (module.contains("training")) return "Training";
        if (module.contains("report")) return "Reporting";
        if (module.contains("admin") || module.contains("security")) return "Administration";
        return modules.get(0);
    }

    /** Server-side list: search, filters, sort and pagination all resolved here. */
    @Transactional
    public com.eqms.dto.user.PageResponse<PermissionSetResponse> listPaged(
            int page, int limit, String search, String status, String type,
            String module, String category, String sortBy, String sortDir) {
        return listPaged(page, limit, search, status, type, module, category,
                null, null, null, null, sortBy, sortDir, false);
    }

    @Transactional
    public com.eqms.dto.user.PageResponse<PermissionSetResponse> listPaged(
            int page, int limit, String search, String status, String type,
            String module, String category, String sortBy, String sortDir, boolean includeManaged) {
        return listPaged(page, limit, search, status, type, module, category,
                null, null, null, null, sortBy, sortDir, includeManaged);
    }

    @Transactional
    public com.eqms.dto.user.PageResponse<PermissionSetResponse> listPaged(
            int page, int limit, String search, String status, String type,
            String module, String category,
            String createdFrom, String createdTo, String updatedFrom, String updatedTo,
            String sortBy, String sortDir, boolean includeManaged) {
        return listPaged(page, limit, search, status, type, module, category,
                createdFrom, createdTo, updatedFrom, updatedTo, sortBy, sortDir, includeManaged, null);
    }

    /** As above; with `accessProfileId` only the sets attached to that Access Profile are listed (read-only profile details). */
    @Transactional
    public com.eqms.dto.user.PageResponse<PermissionSetResponse> listPaged(
            int page, int limit, String search, String status, String type,
            String module, String category,
            String createdFrom, String createdTo, String updatedFrom, String updatedTo,
            String sortBy, String sortDir, boolean includeManaged, UUID accessProfileId) {
        requireView();
        var links = accessProfileId == null ? List.<com.eqms.entity.AccessProfilePermissionSet>of()
                : accessProfilePermissionSetRepository.findByAccessProfileId(accessProfileId);
        java.util.Set<UUID> attached = accessProfileId == null ? null
                : links.stream().map(link -> link.getPermissionSetId()).collect(Collectors.toSet());
        // The auto-managed set of the profile itself (its direct permissions) is edited on the Permissions tab; every other ROLE_ set attached to it
        // (the managed set of another profile) grants permissions through this profile and is listed with the shared sets.
        String ownManagedCode = links.stream().map(com.eqms.entity.AccessProfilePermissionSet::getAccessProfile)
                .filter(java.util.Objects::nonNull).map(profile -> MANAGED_SET_PREFIX + profile.getCode()).findFirst().orElse(null);
        List<PermissionSetResponse> all = permissionSetRepository.findAllByOrderByNameAsc()
                .stream()
                .filter(ps -> attached == null || attached.contains(ps.getId()))
                .filter(ps -> isListed(ps.getCode(), includeManaged, attached != null, ownManagedCode))
                .map(this::toResponse).collect(Collectors.toList());

        String q = search == null ? "" : search.trim().toLowerCase(java.util.Locale.ROOT);
        List<PermissionSetResponse> filtered = all.stream().filter(psr -> {
            if ("ACTIVE".equalsIgnoreCase(status) && !psr.active()) return false;
            if ("INACTIVE".equalsIgnoreCase(status) && psr.active()) return false;
            if ("SYSTEM".equalsIgnoreCase(type) && !psr.system()) return false;
            if ("CUSTOM".equalsIgnoreCase(type) && psr.system()) return false;
            if (StringUtils.hasText(module) && !"ALL".equalsIgnoreCase(module) && !psr.modules().contains(com.eqms.util.ModuleKeys.canonical(module))) return false;
            if (StringUtils.hasText(category) && !"ALL".equalsIgnoreCase(category) && !psr.category().equals(category)) return false;
            if (!isWithinDateRange(psr.createdAt(), createdFrom, createdTo)) return false;
            if (!isWithinDateRange(psr.updatedAt(), updatedFrom, updatedTo)) return false;
            if (q.isEmpty()) return true;
            return com.eqms.util.SearchText.containsFolded(psr.name() + " " + psr.code() + " " + (psr.description() == null ? "" : psr.description())
                    + " " + String.join(" ", psr.modules()) + " " + psr.category(), q);
        }).collect(Collectors.toList());

        Comparator<PermissionSetResponse> cmp = switch (sortBy == null ? "name" : sortBy) {
            case "permissionCount" -> Comparator.comparingInt(PermissionSetResponse::permissionCount);
            case "moduleCount" -> Comparator.comparingInt(psr -> psr.modules().size());
            case "status" -> Comparator.comparing(psr -> psr.active() ? 0 : 1);
            case "type" -> Comparator.comparing(psr -> psr.system() ? 0 : 1);
            case "createdAt" -> Comparator.comparing(PermissionSetResponse::createdAt, Comparator.nullsLast(Comparator.naturalOrder()));
            case "updatedAt" -> Comparator.comparing(PermissionSetResponse::updatedAt, Comparator.nullsLast(Comparator.naturalOrder()));
            default -> Comparator.comparing(PermissionSetResponse::name, String.CASE_INSENSITIVE_ORDER);
        };
        if ("desc".equalsIgnoreCase(sortDir)) cmp = cmp.reversed();
        filtered.sort(cmp);

        int safePage = Math.max(page, 1);
        int safeLimit = Math.max(limit, 1);
        int total = filtered.size();
        int totalPages = Math.max(1, (int) Math.ceil((double) total / safeLimit));
        int from = Math.min((safePage - 1) * safeLimit, total);
        int to = Math.min(from + safeLimit, total);
        var pageRows = filtered.subList(from, to);
        Map<UUID, Long> usage = new java.util.HashMap<>();
        if (!pageRows.isEmpty()) {
            for (Object[] count : accessProfilePermissionSetRepository.countUsageForPage(pageRows.stream().map(PermissionSetResponse::id).toList())) {
                usage.put((UUID) count[0], ((Number) count[1]).longValue());
            }
        }
        UserAccount actor = currentUserService.requireCurrentUser();
        boolean view = canView(actor), manage = canManage(actor);
        var rowsWithCapabilities = pageRows.stream().map(row -> row.withCapabilities(buildCapabilities(
                row.id(), row.system(), row.active(), usage.getOrDefault(row.id(), 0L), view, manage))).toList();
        return new com.eqms.dto.user.PageResponse<>(
                rowsWithCapabilities,
                new com.eqms.dto.user.PaginationResponse(safePage, safeLimit, total, totalPages));
    }

    /** Dropdown values for the list filters (modules, categories, statuses, types). */
    @Transactional
    public Map<String, List<String>> getListOptions() {
        requireView();
        List<PermissionSetResponse> all = permissionSetRepository.findAllByOrderByNameAsc()
                .stream().map(this::toResponse).toList();
        List<String> modules = all.stream().flatMap(psr -> psr.modules().stream()).distinct().sorted().toList();
        List<String> categories = all.stream().map(PermissionSetResponse::category).distinct().sorted().toList();
        return Map.of(
                "modules", modules,
                "categories", categories,
                "statuses", List.of("ACTIVE", "INACTIVE"),
                "types", List.of("SYSTEM", "CUSTOM"));
    }

    private static final DateTimeFormatter DATE_QUERY_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /** DateRangePicker sends local calendar dates.  The end boundary is exclusive so an entire end day is included. */
    private boolean isWithinDateRange(Instant value, String from, String to) {
        if (value == null) return !StringUtils.hasText(from) && !StringUtils.hasText(to);
        Instant fromInstant = parseDayStart(from);
        if (fromInstant != null && value.isBefore(fromInstant)) return false;
        Instant toExclusive = parseDayEndExclusive(to);
        return toExclusive == null || value.isBefore(toExclusive);
    }

    private Instant parseDayStart(String value) {
        LocalDate date = parseFilterDate(value);
        return date == null ? null : date.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant();
    }

    private Instant parseDayEndExclusive(String value) {
        LocalDate date = parseFilterDate(value);
        return date == null ? null : date.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant();
    }

    private LocalDate parseFilterDate(String value) {
        if (!StringUtils.hasText(value)) return null;
        try {
            return LocalDate.parse(value.trim(), DATE_QUERY_FORMAT);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    /**
     * The reason typed into the e-signature modal is otherwise only persisted on the
     * ElectronicSignature row (via securityChangeSignatureService.record's reason param) and never
     * surfaced in the Audit Trail's own comment/description -- a reviewer reading the Audit Trail
     * detail saw no trace of it. Fold it into the action's own comment so it's visible there too.
     */
    private String withReason(String comment, String reason) {
        return StringUtils.hasText(reason) ? comment + " Reason: " + reason : comment;
    }
}
