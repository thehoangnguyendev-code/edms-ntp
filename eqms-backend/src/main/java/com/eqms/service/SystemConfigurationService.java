package com.eqms.service;

import com.eqms.util.ConfigurationAuditPage;
import com.eqms.util.DateTimeFormatUtils;
import com.eqms.dto.user.SystemConfigurationRequest;
import com.eqms.dto.user.SystemConfigurationResponse;
import com.eqms.dto.user.SecurityConfigurationRequest;
import com.eqms.dto.user.SecurityConfigurationResponse;
import com.eqms.dto.user.StoragePathPreviewResponse;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.auth.CurrentUserService;
import com.eqms.entity.SystemConfiguration;
import com.eqms.entity.UserAccount;
import com.eqms.repository.SystemConfigurationRepository;
import com.eqms.repository.UserAccountRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.Objects;

@Service
public class SystemConfigurationService {

    private static final String DEFAULT_CONFIG_KEY = "default";
    private static final UUID SYSTEM_CONFIG_AUDIT_ENTITY_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final String ACTION_SYSTEM_CONFIGURATION_UPDATED = "SYSTEM_CONFIGURATION_UPDATED";
    private static final String ACTION_SYSTEM_SECURITY_CONFIGURATION_UPDATED = "SYSTEM_SECURITY_CONFIGURATION_UPDATED";
    private static final String SECRET_MASK = OnlyOfficeConfigurationService.SECRET_MASK;

    private final SystemConfigurationRepository repository;
    private final UserAccountRepository userRepository;
    private final ObjectMapper objectMapper;
    private final AuditTrailService auditTrailService;
    private final CurrentUserService currentUserService;
    private final NotificationRealtimeService notificationRealtimeService;

    @org.springframework.beans.factory.annotation.Autowired
    private PermissionEvaluationService permissionEvaluationService;
    @org.springframework.beans.factory.annotation.Autowired
    private AuthBackgroundVideoStore authBackgroundVideoStore;
    private final EmailNotificationService emailNotificationService;
    private final StoragePathBuilder storagePathBuilder;
    private final String defaultMinioEndpoint;
    private final String defaultMinioBucket;
    private final String defaultMinioAccessKeyId;
    private final String defaultMinioSecretAccessKey;
    private final String defaultMinioDocumentsPrefix;
    private final String defaultMinioControlledCopiesPrefix;
    private final String defaultMinioTemplatesPrefix;
    private final String defaultMinioTrainingPrefix;
    private final String defaultMinioAuditPrefix;
    private final String defaultMinioTempPrefix;
    private final int defaultMinioRetentionYears;

    /** Stateless apart from its render cache; the controller serving the icons has its own instance. Only the version and the checks are used here. */
    private final PwaBrandingService pwaBranding = new PwaBrandingService();

    private com.eqms.repository.InAppDesignRepository inAppDesignRepository;

    /** Set by Spring; a setter keeps the constructor as it is (the design is read only to publish the toast). */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setInAppDesignRepository(com.eqms.repository.InAppDesignRepository inAppDesignRepository) {
        this.inAppDesignRepository = inAppDesignRepository;
    }

    public SystemConfigurationService(
            SystemConfigurationRepository repository,
            UserAccountRepository userRepository,
            ObjectMapper objectMapper,
            AuditTrailService auditTrailService,
            CurrentUserService currentUserService,
            NotificationRealtimeService notificationRealtimeService,
            EmailNotificationService emailNotificationService,
            StoragePathBuilder storagePathBuilder,
            @Value("${app.minio.endpoint:http://localhost:9000}") String defaultMinioEndpoint,
            @Value("${app.minio.bucket:eqms-gmp-revisions}") String defaultMinioBucket,
            @Value("${app.minio.access-key:eqms-minio}") String defaultMinioAccessKeyId,
            @Value("${app.minio.secret-key:eqms-minio-secret}") String defaultMinioSecretAccessKey,
            @Value("${app.minio.documents-prefix:documents}") String defaultMinioDocumentsPrefix,
            @Value("${app.minio.controlled-copies-prefix:controlled-copies}") String defaultMinioControlledCopiesPrefix,
            @Value("${app.minio.templates-prefix:templates}") String defaultMinioTemplatesPrefix,
            @Value("${app.minio.training-prefix:training}") String defaultMinioTrainingPrefix,
            @Value("${app.minio.audit-prefix:audit}") String defaultMinioAuditPrefix,
            @Value("${app.minio.temp-prefix:temp}") String defaultMinioTempPrefix,
            @Value("${app.minio.retention-years:5}") int defaultMinioRetentionYears
    ) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
        this.auditTrailService = auditTrailService;
        this.currentUserService = currentUserService;
        this.notificationRealtimeService = notificationRealtimeService;
        this.emailNotificationService = emailNotificationService;
        this.storagePathBuilder = storagePathBuilder;
        this.defaultMinioEndpoint = defaultMinioEndpoint;
        this.defaultMinioBucket = defaultMinioBucket;
        this.defaultMinioAccessKeyId = defaultMinioAccessKeyId;
        this.defaultMinioSecretAccessKey = defaultMinioSecretAccessKey;
        this.defaultMinioDocumentsPrefix = defaultMinioDocumentsPrefix;
        this.defaultMinioControlledCopiesPrefix = defaultMinioControlledCopiesPrefix;
        this.defaultMinioTemplatesPrefix = defaultMinioTemplatesPrefix;
        this.defaultMinioTrainingPrefix = defaultMinioTrainingPrefix;
        this.defaultMinioAuditPrefix = defaultMinioAuditPrefix;
        this.defaultMinioTempPrefix = defaultMinioTempPrefix;
        this.defaultMinioRetentionYears = defaultMinioRetentionYears;
    }

    @Transactional
    public SystemConfigurationResponse getConfiguration() {
        return toResponse(requireConfiguration());
    }

    /**
     * The configuration as one person may read it (V806): the sections that belong to a page the person may not open are left out (an empty object, or an empty list for Features),
     * so the Security thresholds, the Integrations and the Notifications settings are not read by someone who holds only the View permission of another page. The General section is
     * shared by three pages: it is returned whole to the pages that own it, without the OnlyOffice connection unless Integrations or Preview File may be opened, and as the OnlyOffice connection alone to those two pages. Documents is operational policy that every document user reads
     * from /settings/system/documents, so it is returned as it is. A save sends only the sections that changed, so a section that was left out is never written back.
     */
    @Transactional
    public SystemConfigurationResponse getConfiguration(java.util.function.Predicate<ConfigurationAuditPage> mayViewPage) {
        SystemConfigurationResponse full = toResponse(requireConfiguration());
        boolean wholeGeneral = mayViewPage.test(ConfigurationAuditPage.GENERAL) || mayViewPage.test(ConfigurationAuditPage.IMAGE_WATERMARK);
        boolean connection = mayViewPage.test(ConfigurationAuditPage.INTEGRATIONS) || mayViewPage.test(ConfigurationAuditPage.PREVIEW_FILE);
        JsonNode generalConfig = objectMapper.createObjectNode();
        if (full.general() instanceof ObjectNode generalObject) {
            if (wholeGeneral) {
                ObjectNode copy = generalObject.deepCopy();
                if (!connection && copy.path("backupSettings").isObject()) {
                    ((ObjectNode) copy.path("backupSettings")).remove("onlyOffice");
                }
                generalConfig = copy;
            } else if (connection && generalObject.path("backupSettings").path("onlyOffice").isObject()) {
                // Integrations and Preview File edit the OnlyOffice connection that is stored in the General section: they get that part only. A save merges it into the stored section.
                ObjectNode only = objectMapper.createObjectNode();
                only.putObject("backupSettings").set("onlyOffice", generalObject.path("backupSettings").path("onlyOffice").deepCopy());
                generalConfig = only;
            }
        }
        return new SystemConfigurationResponse(
                generalConfig,
                mayViewPage.test(ConfigurationAuditPage.SECURITY) ? full.security() : objectMapper.createObjectNode(),
                full.documents(),
                mayViewPage.test(ConfigurationAuditPage.NOTIFICATIONS) ? full.notifications() : objectMapper.createObjectNode(),
                mayViewPage.test(ConfigurationAuditPage.INTEGRATIONS) ? full.integrations() : objectMapper.createObjectNode(),
                mayViewPage.test(ConfigurationAuditPage.FEATURES) ? full.features() : objectMapper.createArrayNode()
        );
    }

    /**
     * Returns display-safe examples from the persisted configuration. The paths are built by
     * the production path builders, preventing the UI from duplicating storage conventions.
     */
    @Transactional(readOnly = true)
    public StoragePathPreviewResponse getStoragePathPreview() {
        JsonNode storage = requireConfiguration().getIntegrationsConfig().path("storage");
        UUID previewId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        String document = "previewdocumentnumber";
        String batch = "previewbatchnumber";
        String copy = "previewcopynumber";
        String module = "previewmodule";
        String entity = "previewentityid";

        return new StoragePathPreviewResponse(
                replacePreviewTokens(storagePathBuilder.revisionSourceV2(storage, document, previewId, "source.pdf"), previewId)
                        .replace("source.pdf", "source.{extension}"),
                replacePreviewTokens(storagePathBuilder.controlledCopyPdfV2(storage, batch, copy, previewId), previewId),
                replacePreviewTokens(storagePathBuilder.publishingComponentTemplateV2(storage, previewId, 1, "previewcomponent", "previewlayout", "source.docx"), previewId)
                        .replace("/v1/", "/v{Version}/")
                        .replace("source.docx", "source.{extension}"),
                replacePreviewTokens(storagePathBuilder.trainingFile(storage, document, "previewrevisionnumber", "previewfiletype", "previewfilename"), previewId),
                replacePreviewTokens(storagePathBuilder.auditEvidence(storage, module, entity, "previewevidencefile"), previewId)
                        .replaceAll("[0-9a-f-]{36}_previewevidencefile$", "{Generated UUID}_{Evidence File}"),
                replacePreviewTokens(storagePathBuilder.tempFile(storage, module, entity, "previewtemporaryfile"), previewId)
                        .replaceAll("[0-9a-f-]{36}_previewtemporaryfile$", "{Generated UUID}_{Temporary File}")
        );
    }

    private String replacePreviewTokens(String path, UUID previewId) {
        return path
                .replace("previewdocumentnumber", "{Document Number}")
                .replace("previewbatchnumber", "{Batch Number}")
                .replace("previewcopynumber", "{Copy Number}")
                .replace("previewrevisionnumber", "{Revision Number}")
                .replace("previewfiletype", "{File Type}")
                .replace("previewfilename", "{File Name}")
                .replace("previewmodule", "{Module}")
                .replace("previewentityid", "{Entity ID}")
                .replace("previewcomponent", "{Component}")
                .replace("previewlayout", "{Layout}")
                .replace(previewId.toString(), "{Revision ID}");
    }

    /** The date and time format is one for the whole system: whatever the request holds, the stored configuration carries the display format. */
    private static JsonNode withDisplayFormat(JsonNode general) {
        if (general == null || !general.isObject()) return general;
        com.fasterxml.jackson.databind.node.ObjectNode copy = general.deepCopy();
        copy.put("dateTimeFormat", DateTimeFormatUtils.DISPLAY_FORMAT_CODE);
        copy.put("timeZone", DateTimeFormatUtils.ZONE_ID);
        return copy;
    }

    @Transactional
    @CacheEvict(cacheNames = {"public-branding", "public-localization"}, allEntries = true)
    public SystemConfigurationResponse updateConfiguration(SystemConfigurationRequest request) {
        return updateConfiguration(request, null);
    }

    /**
     * Saves the configuration. When {@code mayManagePage} is given (the Configuration screen), every page of Configuration that the save really changes must pass it, or the whole save is
     * refused and rolled back (V806: one Manage permission for each page). The pages are those the audit trail uses, so the rule and the record of the change always agree. A caller
     * that is gated by a permission of its own (Document Properties) passes null.
     */
    @Transactional
    @CacheEvict(cacheNames = {"public-branding", "public-localization"}, allEntries = true)
    public SystemConfigurationResponse updateConfiguration(SystemConfigurationRequest request, java.util.function.Predicate<ConfigurationAuditPage> mayManagePage) {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        SystemConfiguration config = requireConfiguration();
        JsonNode previousGeneral = config.getGeneralConfig();
        JsonNode previousSecurity = config.getSecurityConfig();
        JsonNode previousDocuments = config.getDocumentsConfig();
        JsonNode previousNotifications = config.getNotificationsConfig();
        JsonNode previousIntegrations = config.getIntegrationsConfig();
        JsonNode previousFeatures = config.getFeaturesConfig();
        validateSecurityConfig(defaultIfNull(request.security(), config.getSecurityConfig()));
        JsonNode nextGeneral = request.general() == null
                ? config.getGeneralConfig()
                : onlyOfficeConfigurationService.mergeGeneralConfigForStorage(request.general(), config.getGeneralConfig());
        // the menu labels are no longer a setting (DEC-UI-2026-12-03-10): a value sent by an old screen is not stored
        if (nextGeneral instanceof ObjectNode generalObject) generalObject.remove("navigationLabelOverrides");
        validateDesktopFilterConfig(nextGeneral);
        validateAlternatingRecordColors(nextGeneral);
        validateMenuColors(nextGeneral);
        LoadingAppearancePolicy.validate(nextGeneral);
        ButtonAppearancePolicy.validate(nextGeneral);
        validateTableColumnDividers(nextGeneral);
        validatePageBackgrounds(nextGeneral);
        JsonNode videoBackground = nextGeneral.path("appearance").path("authBackground");
        if ("video".equals(videoBackground.path("mode").asText()) && (authBackgroundVideoStore == null || !authBackgroundVideoStore.exists(UUID.fromString(videoBackground.path("videoId").asText())))) throw new IllegalArgumentException("Authentication background video does not exist");
        validateTrainingMaterialsLayout(nextGeneral);
        validateSessionCardLayout(nextGeneral);
        validateAuditTabView(nextGeneral);
        validateNotificationInboxLayout(nextGeneral);
        validateStatCardStyle(nextGeneral);
        validateMobileFilterLayout(nextGeneral);
        validateAssistantScanStyle(nextGeneral);
        validateSidebarLayout(nextGeneral);
        validateNavigationProgress(nextGeneral);
        validateLoginLayout(nextGeneral);
        validateLoginCarousel(nextGeneral);
        for (String slideVideo : loginCarouselVideoIds(nextGeneral)) {
            if (authBackgroundVideoStore == null || !authBackgroundVideoStore.exists(UUID.fromString(slideVideo))) throw new IllegalArgumentException("loginCarousel slide video does not exist");
        }
        validateKnowledgeFolderNames(nextGeneral);
        validateSystemHeaderTitle(nextGeneral);
        validateFooter(nextGeneral);
        PwaBrandingService.validate(nextGeneral);
        ImageWatermarkService.validate(nextGeneral);
        OnlyOfficeConfigurationService.validateViewerSettings(nextGeneral);
        nextGeneral = withDisplayFormat(nextGeneral);
        config.setGeneralConfig(nextGeneral);
        config.setSecurityConfig(defaultIfNull(request.security(), config.getSecurityConfig()));
        if (request.documents() != null) {
            validateDocumentsConfig(request.documents());
        }
        config.setDocumentsConfig(mergeDocumentsConfig(request.documents(), config.getDocumentsConfig()));
        validateNotificationRetention(request.notifications());
        config.setNotificationsConfig(defaultIfNull(request.notifications(), config.getNotificationsConfig()));
        validateStorageProvider(request.integrations());
        config.setIntegrationsConfig(request.integrations() == null
                ? config.getIntegrationsConfig()
                : mergeIntegrationsConfigForStorage(request.integrations(), config.getIntegrationsConfig()));
        config.setFeaturesConfig(defaultIfNull(request.features(), config.getFeaturesConfig()));
        SystemConfiguration saved = repository.save(config);
        
        // Also update admin user email to match senderEmail if configured
        if (request.notifications() != null) {
            JsonNode emailConfig = request.notifications().path("emailConfig");
            if (emailConfig != null && !emailConfig.isMissingNode()) {
                String senderEmail = emailConfig.path("senderEmail").asText("");
                if (!senderEmail.isBlank() && !"noreply@eqms.com".equals(senderEmail) && !"noreply@example.com".equals(senderEmail)) {
                    userRepository.findByUsername("admin").ifPresent(admin -> {
                        admin.setEmail(senderEmail);
                        userRepository.save(admin);
                    });
                }
            }
        }
        // One audit record for each page of Configuration that had a change (CONFIGURATION-PAGES-SPLIT-2026-11-17): the page is its own menu, so it is the Object Type.
        Map<ConfigurationAuditPage, List<AuditTrailChangeResponse>> changesByPage = buildConfigurationChanges(
                previousGeneral,
                previousSecurity,
                previousDocuments,
                previousNotifications,
                previousIntegrations,
                previousFeatures,
                saved
        );
        if (mayManagePage != null) {
            for (ConfigurationAuditPage changed : changesByPage.keySet()) {
                if (!mayManagePage.test(changed)) {
                    // thrown before anything is committed: the transaction rolls the whole save back
                    throw new org.springframework.security.access.AccessDeniedException("Current user is not allowed to change the " + changed.name().toLowerCase(Locale.ROOT).replace('_', ' ') + " page of the configuration");
                }
            }
        }
        if (changesByPage.isEmpty()) {
            // nothing that differs (a save of the same values): one record as before, under the kind of the whole configuration
            auditTrailService.logAs(
                    currentUser,
                    "SYSTEM_CONFIGURATION",
                    "System Configuration",
                    SYSTEM_CONFIG_AUDIT_ENTITY_ID,
                    ACTION_SYSTEM_CONFIGURATION_UPDATED,
                    null,
                    null,
                    "Updated system configuration",
                    List.of(new AuditTrailChangeResponse("System Configuration", summarizeConfigFromSections(previousGeneral, previousSecurity, previousDocuments, previousNotifications, previousIntegrations, previousFeatures), summarizeConfig(saved)))
            );
        }
        changesByPage.forEach((page, pageChanges) -> auditTrailService.logAs(
                currentUser,
                page.entityType(),
                "System Configuration",
                SYSTEM_CONFIG_AUDIT_ENTITY_ID,
                ACTION_SYSTEM_CONFIGURATION_UPDATED,
                null,
                null,
                "Updated system configuration",
                pageChanges
        ));
        // No e-mail or bell notification to the person who just saved: the screen shows its own "Changes saved" message and the Audit Trail records the change.
        publishBrandingInvalidationAfterCommit(previousGeneral, nextGeneral);
        publishOnlyOfficeViewerInvalidationAfterCommit(previousGeneral, nextGeneral);
        publishDocumentsPreviewInvalidationAfterCommit(previousDocuments, saved.getDocumentsConfig());
        publishSecurityConfigInvalidationAfterCommit(previousSecurity, saved.getSecurityConfig());
        return toResponse(saved);
    }

    /**
     * Session timeout (and other Security tab settings read once into a long-lived browser tab,
     * e.g. by SessionTimeoutGuard) must not wait for that tab's next reload. The event carries no
     * configuration data; each authenticated browser re-reads the system configuration endpoint.
     */
    private void publishSecurityConfigInvalidationAfterCommit(JsonNode previousSecurity, JsonNode nextSecurity) {
        if (Objects.equals(previousSecurity, nextSecurity)) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                notificationRealtimeService.publishGlobalEvent("security-config-updated");
            }
        });
    }

    /**
     * A branding refresh is presentation-only, but clients must never observe it before the
     * configuration and its audit entry commit. The SSE payload contains no configuration data;
     * each authenticated browser re-reads the public branding endpoint after this signal.
     */
    private void publishBrandingInvalidationAfterCommit(JsonNode previousGeneral, JsonNode nextGeneral) {
        if (Objects.equals(previousGeneral, nextGeneral)) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                notificationRealtimeService.publishGlobalEvent("branding-updated");
            }
        });
    }

    /**
     * The OnlyOffice viewer reads its signed UI customization only while it is being created.
     * Notify connected browsers after the configuration and its audit entry commit, so they can
     * re-open an already-authorized viewer without a page reload. The event deliberately carries
     * no configuration, document, or user data.
     */
    private void publishOnlyOfficeViewerInvalidationAfterCommit(JsonNode previousGeneral, JsonNode nextGeneral) {
        if (!hasOnlyOfficeViewerChange(previousGeneral, nextGeneral)) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                notificationRealtimeService.publishGlobalEvent("onlyoffice-viewer-config-updated");
            }
        });
    }

    static boolean hasOnlyOfficeViewerChange(JsonNode previousGeneral, JsonNode nextGeneral) {
        return !Objects.equals(onlyOfficeViewerNode(previousGeneral), onlyOfficeViewerNode(nextGeneral));
    }

    private static JsonNode onlyOfficeViewerNode(JsonNode generalConfig) {
        JsonNode backupSettings = generalConfig == null ? null : generalConfig.get("backupSettings");
        JsonNode onlyOffice = backupSettings == null ? null : backupSettings.get("onlyOffice");
        return onlyOffice == null ? null : onlyOffice.get("viewer");
    }

    private void publishDocumentsPreviewInvalidationAfterCommit(JsonNode previousDocuments, JsonNode nextDocuments) {
        if (!hasDocumentsPreviewChange(previousDocuments, nextDocuments)) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                notificationRealtimeService.publishGlobalEvent("documents-preview-config-updated");
            }
        });
    }

    static boolean hasDocumentsPreviewChange(JsonNode previousDocuments, JsonNode nextDocuments) {
        return !Objects.equals(previewPolicyNode(previousDocuments), previewPolicyNode(nextDocuments));
    }

    private static JsonNode previewPolicyNode(JsonNode documents) {
        ObjectNode result = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        if (documents != null) {
            for (String field : java.util.List.of("enableWatermark", "allowDownload", "pdfPreview")) {
                JsonNode value = documents.get(field);
                if (value != null) result.set(field, value);
            }
        }
        return result;
    }

    /** The saved watermark settings of one target ({@code controlledCopyEvidence}, {@code specimenSignature}); null when never set up. */
    @Transactional(readOnly = true)
    public JsonNode getImageWatermarkConfig(String targetKey) {
        JsonNode general = requireConfiguration().getGeneralConfig();
        JsonNode node = general == null ? null : general.path("imageWatermark").get(targetKey);
        return node == null || node.isNull() ? null : node;
    }

    @Transactional(readOnly = true)
    @Cacheable(cacheNames = "public-branding", key = "'current'")
    public com.eqms.dto.configuration.PublicBrandingResponse getPublicBranding() {
        JsonNode general = requireConfiguration().getGeneralConfig();
        JsonNode appearance = general == null ? null : general.get("appearance");
        // the look of the toast is the in-app notification design of the Notifications Administration
        com.eqms.entity.InAppDesign inAppDesign = inAppDesignRepository == null ? new com.eqms.entity.InAppDesign() : inAppDesignRepository.findAll().stream().findFirst().orElseGet(com.eqms.entity.InAppDesign::new);
        return new com.eqms.dto.configuration.PublicBrandingResponse(
                textValue(general, "systemDisplayName"),
                textValue(general, "systemLogo"),
                appearance != null && textValue(appearance, "systemSidebarCollapsedLogo") != null
                        ? textValue(appearance, "systemSidebarCollapsedLogo")
                        : textValue(general, "systemSidebarCollapsedLogo"),
                appearance != null && appearance.path("showSidebarUserProfile").asBoolean(false),
                appearance != null && appearance.path("compactDesktopFilters").asBoolean(false),
                appearance != null && appearance.path("alternatingRecordColors").asBoolean(false),
                alternatingRecordColor(appearance),
                appearance != null && appearance.path("tableColumnDividers").asBoolean(false),
                publicPageBackground(appearance, "mainBackground"),
                publicPageBackground(appearance, "authBackground"),
                publicPageBackground(appearance, "knowledgeBackground"),
                inAppDesign.getToastPosition(),
                inAppDesign.getToastDurationSeconds(),
                inAppDesign.getToastColor(),
                inAppDesign.getToastShadow(),
                trainingMaterialsLayout(appearance),
                sessionCardLayout(appearance),
                knowledgeFolderNames(appearance),
                knowledgeSidebarFolderNames(appearance),
                appearance == null || appearance.path("knowledgeOpenInNewTab").asBoolean(true),
                textValue(general, "systemFavicon"),
                textValue(general, "systemFooterLeft"),
                textValue(general, "systemFooterRight"),
                footerSwitch(general, "footerShowOnDesktop", true),
                footerSwitch(general, "footerShowOnMobile", false),
                systemHeaderTitle(general, "systemHeaderTitle"),
                systemHeaderTitle(general, "systemHeaderTitleVi"),
                pwaBranding.hasCustomIcon(pwaSource(general)) ? pwaBranding.version(pwaSource(general)) : "",
                blankToNull(textValue(general, PwaBrandingService.SHORT_NAME_FIELD)),
                optionalHexColor(appearance, "menuTextColor"),
                optionalHexColor(appearance, "menuIconColor"),
                auditTabView(appearance),
                auditTabTimelineStyle(appearance),
                notificationInboxLayout(appearance),
                loginLayout(appearance),
                loginCarousel(appearance),
                LoadingAppearancePolicy.publicStyle(appearance),
                LoadingAppearancePolicy.publicColor(appearance),
                loginPanelSide(appearance),
                loginSplitFrame(appearance),
                statCardStyle(appearance),
                mobileFilterLayout(appearance),
                assistantScanStyle(appearance),
                ButtonAppearancePolicy.publicValue(appearance),
                sidebarLayout(appearance),
                appearance != null && appearance.path("headerNavigationProgress").booleanValue()
        );
    }

    /** What the home-screen shortcut is made of. Cached with the rest of the public branding and dropped by the same save. */
    @Transactional(readOnly = true)
    @Cacheable(cacheNames = "public-branding", key = "'pwa'")
    public PwaBrandingService.Source getPwaBrandingSource() {
        return pwaSource(requireConfiguration().getGeneralConfig());
    }

    private PwaBrandingService.Source pwaSource(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        String primary = appearance == null ? null : textValue(appearance, "primaryColor");
        return new PwaBrandingService.Source(
                blankToNull(textValue(general, PwaBrandingService.ICON_FIELD)),
                blankToNull(textValue(general, PwaBrandingService.SHORT_NAME_FIELD)),
                blankToNull(textValue(general, PwaBrandingService.BACKGROUND_FIELD)),
                blankToNull(textValue(general, "systemDisplayName")),
                primary != null && primary.matches("^#[0-9a-fA-F]{6}$") ? primary : null);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    static final int SYSTEM_HEADER_TITLE_MAX_LENGTH = 120;

    /** Blank counts as "not set": the screen then shows no title, so none is invented here. */
    private String systemHeaderTitle(JsonNode general, String field) {
        String value = textValue(general, field);
        return value == null || value.isBlank() ? null : value.strip();
    }

    /** One line of plain text. It is shown as text by the screen, never as markup, but line breaks and control characters make no sense in a title bar. */
    static void validateSystemHeaderTitle(JsonNode general) {
        validateHeaderTitleField(general, "systemHeaderTitle");
        validateHeaderTitleField(general, "systemHeaderTitleVi");
    }

    private static void validateHeaderTitleField(JsonNode general, String field) {
        JsonNode title = general == null ? null : general.get(field);
        if (title == null || title.isNull()) {
            return;
        }
        if (!title.isTextual()) {
            throw new IllegalArgumentException(field + " must be text");
        }
        String text = title.asText();
        if (text.strip().length() > SYSTEM_HEADER_TITLE_MAX_LENGTH) {
            throw new IllegalArgumentException(field + " must be at most " + SYSTEM_HEADER_TITLE_MAX_LENGTH + " characters");
        }
        if (text.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException(field + " must not contain line breaks or control characters");
        }
    }

    static final int SYSTEM_FOOTER_MAX_LENGTH = 500;

    /** A footer switch the administrator never touched keeps the behaviour the screen had before the switches existed. */
    private static boolean footerSwitch(JsonNode general, String field, boolean whenNotSet) {
        JsonNode value = general == null ? null : general.get(field);
        return value != null && value.isBoolean() ? value.asBoolean() : whenNotSet;
    }

    /** Each footer is one line of plain text (shown as text, never as markup); the two switches are true or false. */
    static void validateFooter(JsonNode general) {
        for (String field : new String[]{"systemFooterLeft", "systemFooterRight"}) {
            JsonNode text = general == null ? null : general.get(field);
            if (text == null || text.isNull()) continue;
            if (!text.isTextual()) throw new IllegalArgumentException(field + " must be text");
            if (text.asText().length() > SYSTEM_FOOTER_MAX_LENGTH) throw new IllegalArgumentException(field + " must be at most " + SYSTEM_FOOTER_MAX_LENGTH + " characters");
            if (text.asText().chars().anyMatch(Character::isISOControl)) throw new IllegalArgumentException(field + " must not contain line breaks or control characters");
        }
        for (String field : new String[]{"footerShowOnDesktop", "footerShowOnMobile"}) {
            JsonNode flag = general == null ? null : general.get(field);
            if (flag != null && !flag.isNull() && !flag.isBoolean()) throw new IllegalArgumentException(field + " must be true or false");
        }
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the table. */
    static final java.util.Set<String> TRAINING_MATERIALS_LAYOUTS = java.util.Set.of("TABLE", "TILES");
    static final String DEFAULT_TRAINING_MATERIALS_LAYOUT = "TABLE";

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the calendar card. */
    static final java.util.Set<String> SESSION_CARD_LAYOUTS = java.util.Set.of("CALENDAR", "RAIL");

    static String sessionCardLayout(JsonNode appearance) {
        JsonNode layout = appearance == null ? null : appearance.get("sessionCardLayout");
        return layout != null && layout.isTextual() && SESSION_CARD_LAYOUTS.contains(layout.asText()) ? layout.asText() : "CALENDAR";
    }

    String trainingMaterialsLayout(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "trainingMaterialsLayout");
        return value != null && TRAINING_MATERIALS_LAYOUTS.contains(value) ? value : DEFAULT_TRAINING_MATERIALS_LAYOUT;
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the full name. */
    static final java.util.Set<String> KNOWLEDGE_FOLDER_NAMES = java.util.Set.of("FULL", "ABBREVIATION");
    static final String DEFAULT_KNOWLEDGE_FOLDER_NAMES = "FULL";

    String knowledgeFolderNames(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "knowledgeFolderNames");
        return value != null && KNOWLEDGE_FOLDER_NAMES.contains(value) ? value : DEFAULT_KNOWLEDGE_FOLDER_NAMES;
    }

    /** The sidebar has its own choice; until the administrator makes it, it names the folders as the layout does. */
    String knowledgeSidebarFolderNames(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "knowledgeSidebarFolderNames");
        return value != null && KNOWLEDGE_FOLDER_NAMES.contains(value) ? value : knowledgeFolderNames(appearance);
    }

    static void validateKnowledgeFolderNames(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        for (String field : new String[] {"knowledgeFolderNames", "knowledgeSidebarFolderNames"}) {
            JsonNode names = appearance == null ? null : appearance.get(field);
            if (names != null && !names.isNull() && (!names.isTextual() || !KNOWLEDGE_FOLDER_NAMES.contains(names.asText()))) {
                throw new IllegalArgumentException(field + " must be one of " + KNOWLEDGE_FOLDER_NAMES);
            }
        }
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the table. */
    static final java.util.Set<String> AUDIT_TAB_VIEWS = java.util.Set.of("TABLE", "TIMELINE");
    static final String DEFAULT_AUDIT_TAB_VIEW = "TABLE";
    /** The four timeline designs: a rail with cards, a centre spine, a compact log, a date gutter with a line that fills as the panel scrolls. */
    static final java.util.Set<String> AUDIT_TAB_TIMELINE_STYLES = java.util.Set.of("RAIL", "CENTER", "COMPACT", "SCROLL_LIT");
    static final String DEFAULT_AUDIT_TAB_TIMELINE_STYLE = "COMPACT";

    String auditTabView(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "auditTabView");
        return value != null && AUDIT_TAB_VIEWS.contains(value) ? value : DEFAULT_AUDIT_TAB_VIEW;
    }

    String auditTabTimelineStyle(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "auditTabTimelineStyle");
        return value != null && AUDIT_TAB_TIMELINE_STYLES.contains(value) ? value : DEFAULT_AUDIT_TAB_TIMELINE_STYLE;
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the priority tabs. */
    static final java.util.Set<String> NOTIFICATION_INBOX_LAYOUTS = java.util.Set.of("TABS", "TIMELINE");
    static final String DEFAULT_NOTIFICATION_INBOX_LAYOUT = "TABS";

    String notificationInboxLayout(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "notificationInboxLayout");
        return value != null && NOTIFICATION_INBOX_LAYOUTS.contains(value) ? value : DEFAULT_NOTIFICATION_INBOX_LAYOUT;
    }

    static void validateNotificationInboxLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("notificationInboxLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !NOTIFICATION_INBOX_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("notificationInboxLayout must be one of " + NOTIFICATION_INBOX_LAYOUTS);
        }
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the divided strip. */
    static final java.util.Set<String> STAT_CARD_STYLES = java.util.Set.of("STRIP", "TINT");
    static final String DEFAULT_STAT_CARD_STYLE = "STRIP";

    String statCardStyle(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "statCardStyle");
        return value != null && STAT_CARD_STYLES.contains(value) ? value : DEFAULT_STAT_CARD_STYLE;
    }

    static void validateStatCardStyle(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode style = appearance == null ? null : appearance.get("statCardStyle");
        if (style != null && !style.isNull() && (!style.isTextual() || !STAT_CARD_STYLES.contains(style.asText()))) {
            throw new IllegalArgumentException("statCardStyle must be one of " + STAT_CARD_STYLES);
        }
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the accordion. */
    static final java.util.Set<String> MOBILE_FILTER_LAYOUTS = java.util.Set.of("ACCORDION", "RAIL");
    static final String DEFAULT_MOBILE_FILTER_LAYOUT = "ACCORDION";

    String mobileFilterLayout(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "mobileFilterLayout");
        return value != null && MOBILE_FILTER_LAYOUTS.contains(value) ? value : DEFAULT_MOBILE_FILTER_LAYOUT;
    }

    static void validateMobileFilterLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("mobileFilterLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !MOBILE_FILTER_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("mobileFilterLayout must be one of " + MOBILE_FILTER_LAYOUTS);
        }
    }

    /** Machine values only; the admin UI owns the labels. Missing or unknown values fall back to the reading line. */
    static final java.util.Set<String> ASSISTANT_SCAN_STYLES = java.util.Set.of("TRACE", "RIPPLE", "COMET", "FLOW");
    static final String DEFAULT_ASSISTANT_SCAN_STYLE = "TRACE";

    String assistantScanStyle(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "assistantScanStyle");
        return value != null && ASSISTANT_SCAN_STYLES.contains(value) ? value : DEFAULT_ASSISTANT_SCAN_STYLE;
    }

    static void validateAssistantScanStyle(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode style = appearance == null ? null : appearance.get("assistantScanStyle");
        if (style != null && !style.isNull() && (!style.isTextual() || !ASSISTANT_SCAN_STYLES.contains(style.asText()))) {
            throw new IllegalArgumentException("assistantScanStyle must be one of " + ASSISTANT_SCAN_STYLES);
        }
    }

    static final java.util.Set<String> SIDEBAR_LAYOUTS = java.util.Set.of("SINGLE", "DOUBLE");

    static String sidebarLayout(JsonNode appearance) {
        JsonNode layout = appearance == null ? null : appearance.get("sidebarLayout");
        return layout != null && layout.isTextual() && SIDEBAR_LAYOUTS.contains(layout.asText()) ? layout.asText() : "SINGLE";
    }

    static void validateSidebarLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("sidebarLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !SIDEBAR_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("sidebarLayout must be one of " + SIDEBAR_LAYOUTS);
        }
    }

    static void validateAuditTabView(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode view = appearance == null ? null : appearance.get("auditTabView");
        if (view != null && !view.isNull() && (!view.isTextual() || !AUDIT_TAB_VIEWS.contains(view.asText()))) {
            throw new IllegalArgumentException("auditTabView must be one of " + AUDIT_TAB_VIEWS);
        }
        JsonNode style = appearance == null ? null : appearance.get("auditTabTimelineStyle");
        if (style != null && !style.isNull() && (!style.isTextual() || !AUDIT_TAB_TIMELINE_STYLES.contains(style.asText()))) {
            throw new IllegalArgumentException("auditTabTimelineStyle must be one of " + AUDIT_TAB_TIMELINE_STYLES);
        }
    }

    /** Machine values only; the admin UI owns the labels. CLASSIC is the sign-in screen that existed before; SPLIT is the card with the blue product panel. Missing or unknown values fall back to CLASSIC. */
    static final java.util.Set<String> LOGIN_LAYOUTS = java.util.Set.of("CLASSIC", "SPLIT");
    static final String DEFAULT_LOGIN_LAYOUT = "CLASSIC";

    String loginLayout(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "loginLayout");
        return value != null && LOGIN_LAYOUTS.contains(value) ? value : DEFAULT_LOGIN_LAYOUT;
    }

    static void validateLoginLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("loginLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !LOGIN_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("loginLayout must be one of " + LOGIN_LAYOUTS);
        }
        JsonNode side = appearance == null ? null : appearance.get("loginPanelSide");
        if (side != null && !side.isNull() && (!side.isTextual() || !LOGIN_PANEL_SIDES.contains(side.asText()))) {
            throw new IllegalArgumentException("loginPanelSide must be one of " + LOGIN_PANEL_SIDES);
        }
        JsonNode frame = appearance == null ? null : appearance.get("loginSplitFrame");
        if (frame != null && !frame.isNull() && (!frame.isTextual() || !LOGIN_SPLIT_FRAMES.contains(frame.asText()))) {
            throw new IllegalArgumentException("loginSplitFrame must be one of " + LOGIN_SPLIT_FRAMES);
        }
    }

    /** How the Split sign-in screen fills the window: FULL (form and picture panel fill the whole window) or CARD (a rounded card on the page). Unknown values fall back to FULL. */
    static final java.util.Set<String> LOGIN_SPLIT_FRAMES = java.util.Set.of("FULL", "CARD");

    String loginSplitFrame(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "loginSplitFrame");
        return value != null && LOGIN_SPLIT_FRAMES.contains(value) ? value : "FULL";
    }

    /** Where the picture panel of the Split screen stands; RIGHT is the screen as it was first made. Unknown values fall back to RIGHT. */
    static final java.util.Set<String> LOGIN_PANEL_SIDES = java.util.Set.of("RIGHT", "LEFT");

    String loginPanelSide(JsonNode appearance) {
        String value = appearance == null ? null : textValue(appearance, "loginPanelSide");
        return value != null && LOGIN_PANEL_SIDES.contains(value) ? value : "RIGHT";
    }

    static final int LOGIN_CAROUSEL_MAX_SLIDES = 6;
    static final int LOGIN_CAROUSEL_MIN_SECONDS = 3;
    static final int LOGIN_CAROUSEL_MAX_SECONDS = 30;
    static final int LOGIN_CAROUSEL_DEFAULT_SECONDS = 6;
    static final int LOGIN_CAROUSEL_MAX_TITLE = 80;
    static final int LOGIN_CAROUSEL_MAX_SUBTITLE = 200;
    static final int LOGIN_CAROUSEL_MAX_LABEL = 40;
    /** The texts of a slide beside title and subtitle (English): the Vietnamese title and subtitle, and the small label at the top in both languages. */
    static final java.util.List<String> LOGIN_CAROUSEL_TEXT_FIELDS = java.util.List.of("titleVi", "subtitleVi", "label", "labelVi");
    /** How one slide gives way to the next: cross-fade with a slow zoom (the first behaviour), plain cross-fade, sideways slide, quick zoom. */
    static final java.util.Set<String> LOGIN_CAROUSEL_TRANSITIONS = java.util.Set.of("KEN_BURNS", "FADE", "SLIDE", "ZOOM");
    static final String LOGIN_CAROUSEL_DEFAULT_TRANSITION = "KEN_BURNS";
    private static final int LOGIN_CAROUSEL_MAX_IMAGE_BYTES = 1048576;
    private static final java.util.regex.Pattern LOGIN_CAROUSEL_VIDEO_ID = java.util.regex.Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
    private static final java.util.regex.Pattern LOGIN_CAROUSEL_IMAGE = java.util.regex.Pattern.compile("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$");

    /**
     * The pictures and texts of the right-hand panel of the Split sign-in screen, as the administrator saved them; null when there are none (the screen then draws
     * its product preview). Only the known fields are passed on, so nothing else that is stored beside them can reach a screen that nobody has signed in to.
     */
    JsonNode loginCarousel(JsonNode appearance) {
        JsonNode value = appearance == null ? null : appearance.get("loginCarousel");
        JsonNode slides = value == null ? null : value.get("slides");
        if (slides == null || !slides.isArray() || slides.isEmpty()) return null;
        com.fasterxml.jackson.databind.node.ObjectNode safe = new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode();
        JsonNode seconds = value.get("intervalSeconds");
        safe.put("intervalSeconds", seconds != null && seconds.isIntegralNumber() && seconds.canConvertToInt() ? seconds.intValue() : LOGIN_CAROUSEL_DEFAULT_SECONDS);
        String transition = value.path("transition").asText("");
        safe.put("transition", LOGIN_CAROUSEL_TRANSITIONS.contains(transition) ? transition : LOGIN_CAROUSEL_DEFAULT_TRANSITION);
        com.fasterxml.jackson.databind.node.ArrayNode out = safe.putArray("slides");
        for (JsonNode slide : slides) {
            com.fasterxml.jackson.databind.node.ObjectNode item = out.addObject();
            item.put("title", slide.path("title").asText(""));
            item.put("subtitle", slide.path("subtitle").asText(""));
            item.put("image", slide.path("image").asText(""));
            // the texts of a slide in the two languages of the application: title/subtitle/label are English, the *Vi fields Vietnamese (empty: the other language is shown)
            for (String field : LOGIN_CAROUSEL_TEXT_FIELDS) item.put(field, slide.path(field).asText(""));
            // a slide may play a video (optimized on upload); its picture is the first frame, drawn at once while the video loads
            String video = slide.path("video").asText("");
            if (LOGIN_CAROUSEL_VIDEO_ID.matcher(video).matches()) item.put("video", video);
        }
        return safe;
    }

    /** 1 to 6 slides, each with a picture (PNG, JPEG or WebP of up to 1 MB), a title and a subtitle; the time between slides is 3 to 30 seconds. */
    static void validateLoginCarousel(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode value = appearance == null ? null : appearance.get("loginCarousel");
        if (value == null || value.isNull()) return;
        if (!value.isObject()) throw new IllegalArgumentException("loginCarousel must be an object");
        JsonNode seconds = value.get("intervalSeconds");
        if (seconds != null && (!seconds.isIntegralNumber() || !seconds.canConvertToInt() || seconds.intValue() < LOGIN_CAROUSEL_MIN_SECONDS || seconds.intValue() > LOGIN_CAROUSEL_MAX_SECONDS)) {
            throw new IllegalArgumentException("loginCarousel intervalSeconds must be between " + LOGIN_CAROUSEL_MIN_SECONDS + " and " + LOGIN_CAROUSEL_MAX_SECONDS);
        }
        JsonNode transition = value.get("transition");
        if (transition != null && !transition.isNull() && (!transition.isTextual() || !LOGIN_CAROUSEL_TRANSITIONS.contains(transition.asText()))) {
            throw new IllegalArgumentException("loginCarousel transition must be one of " + new java.util.TreeSet<>(LOGIN_CAROUSEL_TRANSITIONS));
        }
        JsonNode slides = value.get("slides");
        if (slides == null || !slides.isArray() || slides.size() > LOGIN_CAROUSEL_MAX_SLIDES) {
            throw new IllegalArgumentException("loginCarousel slides must be a list of at most " + LOGIN_CAROUSEL_MAX_SLIDES);
        }
        for (JsonNode slide : slides) {
            if (!slide.isObject()) throw new IllegalArgumentException("loginCarousel slide must be an object");
            JsonNode title = slide.get("title"), subtitle = slide.get("subtitle"), image = slide.get("image");
            if (title != null && (!title.isTextual() || title.asText().length() > LOGIN_CAROUSEL_MAX_TITLE)) throw new IllegalArgumentException("loginCarousel title is too long");
            if (subtitle != null && (!subtitle.isTextual() || subtitle.asText().length() > LOGIN_CAROUSEL_MAX_SUBTITLE)) throw new IllegalArgumentException("loginCarousel subtitle is too long");
            for (String field : LOGIN_CAROUSEL_TEXT_FIELDS) {
                JsonNode text = slide.get(field);
                int max = field.startsWith("label") ? LOGIN_CAROUSEL_MAX_LABEL : field.startsWith("title") ? LOGIN_CAROUSEL_MAX_TITLE : LOGIN_CAROUSEL_MAX_SUBTITLE;
                if (text != null && !text.isNull() && (!text.isTextual() || text.asText().length() > max)) throw new IllegalArgumentException("loginCarousel " + field + " is too long");
            }
            if (image == null || !image.isTextual() || image.asText().length() > 1400000 || !LOGIN_CAROUSEL_IMAGE.matcher(image.asText()).matches()) throw new IllegalArgumentException("loginCarousel slide has invalid image");
            try {
                if (java.util.Base64.getDecoder().decode(image.asText().substring(image.asText().indexOf(',') + 1)).length > LOGIN_CAROUSEL_MAX_IMAGE_BYTES) throw new IllegalArgumentException("loginCarousel image is too large");
            } catch (IllegalArgumentException ex) {
                throw new IllegalArgumentException("loginCarousel slide has invalid image", ex);
            }
            JsonNode video = slide.get("video");
            if (video != null && !video.isNull() && (!video.isTextual() || !LOGIN_CAROUSEL_VIDEO_ID.matcher(video.asText()).matches())) throw new IllegalArgumentException("loginCarousel slide has invalid video");
        }
    }

    /** The videos of the slides of the sign-in screen (their ids); empty when no slide plays a video. */
    public static java.util.List<String> loginCarouselVideoIds(JsonNode general) {
        JsonNode slides = general == null ? null : general.path("appearance").path("loginCarousel").path("slides");
        java.util.List<String> ids = new java.util.ArrayList<>();
        if (slides != null && slides.isArray()) for (JsonNode slide : slides) {
            String video = slide.path("video").asText("");
            if (LOGIN_CAROUSEL_VIDEO_ID.matcher(video).matches()) ids.add(video);
        }
        return ids;
    }

    static void validateSessionCardLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("sessionCardLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !SESSION_CARD_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("sessionCardLayout must be one of " + SESSION_CARD_LAYOUTS);
        }
    }

    static void validateTrainingMaterialsLayout(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode layout = appearance == null ? null : appearance.get("trainingMaterialsLayout");
        if (layout != null && !layout.isNull() && (!layout.isTextual() || !TRAINING_MATERIALS_LAYOUTS.contains(layout.asText()))) {
            throw new IllegalArgumentException("trainingMaterialsLayout must be one of " + TRAINING_MATERIALS_LAYOUTS);
        }
    }

    static void validateNavigationProgress(JsonNode general) {
        JsonNode value = general == null ? null : general.path("appearance").get("headerNavigationProgress");
        if (value != null && !value.isBoolean()) {
            throw new IllegalArgumentException("headerNavigationProgress must be true or false");
        }
    }

    static void validateDesktopFilterConfig(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode compact = appearance == null ? null : appearance.get("compactDesktopFilters");
        if (compact != null && !compact.isBoolean()) {
            throw new IllegalArgumentException("compactDesktopFilters must be true or false");
        }
    }

    /** A colour the administrator chose as "#RRGGBB", or null when the field is missing, empty or not a colour (the built-in colour is then used). */
    static String optionalHexColor(JsonNode appearance, String field) {
        JsonNode color = appearance == null ? null : appearance.get(field);
        return color != null && color.isTextual() && color.asText().matches("^#[0-9a-fA-F]{6}$") ? color.asText() : null;
    }

    /** menuTextColor and menuIconColor (Appearance > Dropdown Menus): empty (use the built-in colour) or a six-digit hex colour. */
    static void validateMenuColors(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        for (String field : new String[] {"menuTextColor", "menuIconColor"}) {
            JsonNode color = appearance == null ? null : appearance.get(field);
            if (color == null || color.isNull()) continue;
            if (!color.isTextual() || (!color.asText().isEmpty() && !color.asText().matches("^#[0-9a-fA-F]{6}$"))) {
                throw new IllegalArgumentException(field + " must be empty or a six-digit hex color");
            }
        }
    }

    private static String alternatingRecordColor(JsonNode appearance) {
        JsonNode color = appearance == null ? null : appearance.get("alternatingRecordColor");
        return color != null && color.isTextual() && color.asText().matches("^#[0-9a-fA-F]{6}$") ? color.asText() : "#F8FAFC";
    }

    static void validateAlternatingRecordColors(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode enabled = appearance == null ? null : appearance.get("alternatingRecordColors");
        JsonNode color = appearance == null ? null : appearance.get("alternatingRecordColor");
        if (enabled != null && !enabled.isBoolean()) throw new IllegalArgumentException("alternatingRecordColors must be true or false");
        if (color != null && (!color.isTextual() || !color.asText().matches("^#[0-9a-fA-F]{6}$"))) throw new IllegalArgumentException("alternatingRecordColor must be a six-digit hex color");
    }

    static void validateTableColumnDividers(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        JsonNode enabled = appearance == null ? null : appearance.get("tableColumnDividers");
        if (enabled != null && !enabled.isBoolean()) throw new IllegalArgumentException("tableColumnDividers must be true or false");
    }

    private static JsonNode publicPageBackground(JsonNode appearance, String field) {
        JsonNode value = appearance == null ? null : appearance.get(field);
        try {
            validatePageBackground(value, field);
            if (value == null || value.isNull()) return null;
            var safe = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
            safe.set("mode", value.get("mode"));
            safe.set("colors", value.get("colors").deepCopy());
            safe.set("angle", value.get("angle"));
            for (String key : new String[]{"stops", "centerX", "centerY", "image", "imageFit", "overlayColor", "overlayOpacity", "videoId", "videoLoop"}) {
                if ("image".equals(key) && !"image".equals(value.path("mode").asText())) continue;
                if (value.has(key)) safe.set(key, value.get(key).deepCopy());
            }
            return safe;
        }
        catch (IllegalArgumentException ignored) { return null; }
    }

    static void validatePageBackgrounds(JsonNode general) {
        JsonNode appearance = general == null ? null : general.get("appearance");
        validatePageBackground(appearance == null ? null : appearance.get("mainBackground"), "mainBackground");
        validatePageBackground(appearance == null ? null : appearance.get("authBackground"), "authBackground");
        validatePageBackground(appearance == null ? null : appearance.get("knowledgeBackground"), "knowledgeBackground");
    }

    private static void validatePageBackground(JsonNode value, String field) {
        if (value == null || value.isNull()) return;
        if (!value.isObject()) throw new IllegalArgumentException(field + " must be an object");
        JsonNode mode = value.get("mode"), colors = value.get("colors"), angle = value.get("angle");
        if (mode == null || !mode.isTextual() || !java.util.Set.of("default", "solid", "linear", "radial", "conic", "image", "video").contains(mode.asText()) || (java.util.Set.of("image", "video").contains(mode.asText()) && !"authBackground".equals(field))) throw new IllegalArgumentException(field + " has an invalid mode");
        if (colors == null || !colors.isArray() || colors.size() < 2 || colors.size() > 5) throw new IllegalArgumentException(field + " requires 2 to 5 colors");
        for (JsonNode color : colors) if (!color.isTextual() || !color.asText().matches("^#[0-9a-fA-F]{6}$")) throw new IllegalArgumentException(field + " requires hex colors");
        if (angle == null || !angle.isIntegralNumber() || !angle.canConvertToInt() || angle.intValue() < 0 || angle.intValue() > 360) throw new IllegalArgumentException(field + " angle must be between 0 and 360");
        JsonNode stops = value.get("stops");
        if (stops != null) {
            if (!stops.isArray() || stops.size() != colors.size()) throw new IllegalArgumentException(field + " has invalid stops");
            int previous = 0;
            for (JsonNode stop : stops) {
                if (!stop.isIntegralNumber() || !stop.canConvertToInt() || stop.intValue() < previous || stop.intValue() > 100) throw new IllegalArgumentException(field + " has invalid stops");
                previous = stop.intValue();
            }
        }
        for (String key : new String[]{"centerX", "centerY", "overlayOpacity"}) {
            JsonNode number = value.get(key);
            if (number != null && (!number.isIntegralNumber() || !number.canConvertToInt() || number.intValue() < 0 || number.intValue() > 100)) throw new IllegalArgumentException(field + " has invalid " + key);
        }
        JsonNode overlay = value.get("overlayColor"), fit = value.get("imageFit"), image = value.get("image");
        if (overlay != null && (!overlay.isTextual() || !overlay.asText().matches("^#[0-9a-fA-F]{6}$"))) throw new IllegalArgumentException(field + " has invalid overlay");
        if (fit != null && (!fit.isTextual() || !java.util.Set.of("cover", "contain", "repeat").contains(fit.asText()))) throw new IllegalArgumentException(field + " has invalid image fit");
        if (image != null) {
            if (!"authBackground".equals(field) || !image.isTextual() || image.asText().length() > 1400000 || !image.asText().matches("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$")) throw new IllegalArgumentException(field + " has invalid image");
            try { if (java.util.Base64.getDecoder().decode(image.asText().substring(image.asText().indexOf(',') + 1)).length > 1048576) throw new IllegalArgumentException(field + " image is too large"); }
            catch (IllegalArgumentException ex) { throw new IllegalArgumentException(field + " has invalid image", ex); }
        }
        if ("image".equals(mode.asText()) && image == null) throw new IllegalArgumentException(field + " requires an image");
        JsonNode videoId = value.get("videoId"), videoLoop = value.get("videoLoop");
        if (videoId != null && (!"authBackground".equals(field) || !videoId.isTextual() || !videoId.asText().matches("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))) throw new IllegalArgumentException(field + " has invalid video ID");
        if (videoLoop != null && !videoLoop.isBoolean()) throw new IllegalArgumentException(field + " has invalid repeat setting");
        if ("video".equals(mode.asText()) && videoId == null) throw new IllegalArgumentException(field + " requires a video");
    }

    @Transactional(readOnly = true)
    @Cacheable(cacheNames = "public-localization", key = "'current'")
    public com.eqms.dto.configuration.PublicLocalizationResponse getPublicLocalization() {
        JsonNode general = requireConfiguration().getGeneralConfig();
        JsonNode locale = general == null ? null : general.get("locale");
        return new com.eqms.dto.configuration.PublicLocalizationResponse(
                locale == null ? null : textValue(locale, "language"),
                DateTimeFormatUtils.DISPLAY_FORMAT_CODE,
                DateTimeFormatUtils.ZONE_ID,
                locale == null ? null : textValue(locale, "numberFormat")
        );
    }

    @Transactional(readOnly = true)
    public SecurityConfigurationResponse getSecurityConfiguration() {
        SystemConfiguration config = requireConfiguration();
        return new SecurityConfigurationResponse(getSessionTimeoutMinutes(config), isSessionTimeoutEnabled(config));
    }

    /** Admin-selected seed for the FIRST revision number of newly created documents.
     *  Supported: "0.0.1" (three-part) and "0.1" (two-part). Falls back to "0.0.1". */
    @Transactional(readOnly = true)
    public String getRevisionNumberSeed() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return "0.0.1";
        }
        JsonNode value = documents.get("revisionNumberSeed");
        if (value == null || value.isNull()) {
            return "0.0.1";
        }
        String seed = value.asText("").trim();
        return ("0.0.1".equals(seed) || "0.1".equals(seed)) ? seed : "0.0.1";
    }

    /**
     * Admin-selected fallback Document Name Format (Document Properties screen), used by
     * DocumentService#generateDocumentNumber only when the Document Type being numbered has no
     * Format of its own assigned. Null when unset -- callers fall back to the legacy hardcoded
     * "TYPE.NNNN" shape, same as if this key never existed.
     */
    @Transactional(readOnly = true)
    public java.util.UUID getDefaultDocumentNameFormatId() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return null;
        }
        JsonNode value = documents.get("defaultDocumentNameFormatId");
        String text = value == null || value.isNull() ? null : value.asText(null);
        if (text == null || text.trim().isEmpty()) {
            return null;
        }
        try {
            return java.util.UUID.fromString(text.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    /**
     * Zero-padding width for the Serial Number Document Component (Document Properties screen).
     * Defaults to 4 (the pre-existing hardcoded behavior) when unset or out of the sane 1-9 range
     * -- 9 is the practical ceiling before a serial number risks overflowing a 32-bit sequence
     * column. Only affects NEW document numbers generated going forward; existing document
     * numbers already issued at a different width are never rewritten.
     */
    @Transactional(readOnly = true)
    public int getSerialNumberDigits() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return 4;
        }
        JsonNode value = documents.get("serialNumberDigits");
        if (value == null || value.isNull() || !value.isIntegralNumber()) {
            return 4;
        }
        int digits = value.asInt(4);
        return digits >= 1 && digits <= 9 ? digits : 4;
    }

    /** How a Document Number is given (Document Properties): "AUTO" (the system generates it, the default) or "MANUAL" (the creator types it). */
    @Transactional(readOnly = true)
    public String getDocumentNumberEntryMode() {
        return entryMode("documentNumberEntryMode");
    }

    private String entryMode(String key) {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        JsonNode value = documents == null ? null : documents.get(key);
        return value != null && value.isTextual() && "MANUAL".equals(value.asText()) ? "MANUAL" : "AUTO";
    }

    /**
     * The 4 Document Master participant roles -- one independent on/off setting each (Document
     * Properties > Protection & Distribution) -- whose REMOVED holder keeps read-only visibility of
     * the Document afterwards (e.g. a DCO reassigning the Author via "Edit Revision for Upgrade" on
     * Document Detail), via the permanent {@code document_stakeholder_history} record of everyone
     * who was ever assigned that role (see V458). Each defaults to false -- zero behavior change
     * for anyone who never touches this setting: a removed participant with no separate
     * revision-level footprint stops seeing the Document, exactly as before this setting existed.
     */
    private static final java.util.Map<String, String> RETAIN_VISIBILITY_CONFIG_KEY_BY_PARTICIPANT_TYPE = java.util.Map.of(
            "AUTHOR", "retainVisibilityForRemovedAuthor",
            "CO_AUTHOR", "retainVisibilityForRemovedCoAuthor",
            "REVIEWER", "retainVisibilityForRemovedReviewer",
            "APPROVER", "retainVisibilityForRemovedApprover"
    );

    /** The subset of AUTHOR/CO_AUTHOR/REVIEWER/APPROVER currently enabled -- empty set (not null)
     *  when none are, so callers can pass it straight into an IN-clause. */
    @Transactional(readOnly = true)
    public java.util.Set<String> getRetainVisibilityForRemovedParticipantTypes() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return java.util.Set.of();
        }
        java.util.Set<String> enabled = new java.util.LinkedHashSet<>();
        for (var entry : RETAIN_VISIBILITY_CONFIG_KEY_BY_PARTICIPANT_TYPE.entrySet()) {
            JsonNode value = documents.get(entry.getValue());
            if (value != null && value.asBoolean(false)) {
                enabled.add(entry.getKey());
            }
        }
        return enabled;
    }

    /**
     * Whether Document Revision Reviewers may act in any order (true) instead of the historical
     * one-at-a-time sequence gated by {@code sequenceOrder} (false, the default -- zero behavior
     * change for anyone who never touches this setting). Read by
     * RevisionWorkflowAuthorizationService (who may act right now) and RevisionService (server-side
     * re-check at the point of action) -- both must agree, so this is the single source of truth
     * for either to consult rather than each keeping its own flag.
     */
    /** Days a Review/Approval may wait before the assignee is reminded; 0 disables reminders. */
    @Transactional(readOnly = true)
    public int getWorkflowReminderAfterDays() {
        return getDaysDocumentsConfig("workflowReminderAfterDays", 3);
    }

    /** Days a Review/Approval may wait before Document Control is told; 0 disables escalation. */
    @Transactional(readOnly = true)
    public int getWorkflowEscalationAfterDays() {
        return getDaysDocumentsConfig("workflowEscalationAfterDays", 7);
    }

    /** How many documents each Knowledge portal card lists (1-20, default 5). */
    @Transactional(readOnly = true)
    public int getKnowledgePortalTopCount() {
        int value = getDaysDocumentsConfig("knowledgePortalTopCount", 5);
        return value >= 1 && value <= 20 ? value : 5;
    }

    /** Days of views that count towards "Most Viewed" (1-365, default 30). */
    @Transactional(readOnly = true)
    public int getKnowledgePortalViewsWindowDays() {
        int value = getDaysDocumentsConfig("knowledgePortalViewsWindowDays", 30);
        return value >= 1 ? value : 30;
    }

    /** Knowledge Base visibility (a separate setting from Record Visibility): a user sees the Effective documents of their own Department (the default). */
    public static final String KNOWLEDGE_VISIBILITY_OWN_DEPARTMENT = "OWN_DEPARTMENT";
    /** Knowledge Base visibility: a user sees the Effective documents of every Department of the Business Unit their own Department belongs to. */
    public static final String KNOWLEDGE_VISIBILITY_OWN_BUSINESS_UNIT = "OWN_BUSINESS_UNIT";
    /** Knowledge Base visibility: a user sees the Effective documents of the whole system. */
    public static final String KNOWLEDGE_VISIBILITY_ALL = "ALL";
    /** Knowledge Base visibility: a user sees only what the Department Head of a document's Department shared with them. Closed by default. */
    public static final String KNOWLEDGE_VISIBILITY_SHARING = "SHARING";
    static final java.util.Set<String> KNOWLEDGE_VISIBILITY_MODES = java.util.Set.of(
            KNOWLEDGE_VISIBILITY_OWN_DEPARTMENT, KNOWLEDGE_VISIBILITY_OWN_BUSINESS_UNIT, KNOWLEDGE_VISIBILITY_ALL, KNOWLEDGE_VISIBILITY_SHARING);

    /**
     * How the Knowledge Base decides who sees a document: OWN_DEPARTMENT (the default, today's behaviour), OWN_BUSINESS_UNIT (the whole Business Unit
     * of the user), ALL (every Effective document) or SHARING (what the Heads shared). Only SHARING has anything to share: in the others the
     * Share menu does not exist. A missing or unknown value is OWN_DEPARTMENT.
     */
    @Transactional(readOnly = true)
    public String getKnowledgeVisibilityMode() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        JsonNode value = documents == null ? null : documents.get("knowledgeVisibilityMode");
        return value != null && value.isTextual() && KNOWLEDGE_VISIBILITY_MODES.contains(value.asText())
                ? value.asText() : KNOWLEDGE_VISIBILITY_OWN_DEPARTMENT;
    }

    public static final String EFFECTIVE_DATE_AFTER_APPROVAL = "AFTER_APPROVAL";
    public static final String EFFECTIVE_DATE_AFTER_TRAINING = "AFTER_TRAINING";
    public static final String EFFECTIVE_DATE_AFTER_PUBLISH = "AFTER_PUBLISH";

    /**
     * What event the Effective Date is counted from: AFTER_APPROVAL (last Approver completed, the
     * default), AFTER_TRAINING (training completion date) or AFTER_PUBLISH (the DCO publishing).
     * Unknown or missing values fall back to the default. Legacy single setting, superseded by the
     * Required/Non-Required Training split below but kept as the migration fallback for installs
     * saved before the split.
     */
    @Transactional(readOnly = true)
    public String getEffectiveDateBasis() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        String value = documents == null || documents.get("effectiveDateBasis") == null
                ? null : documents.get("effectiveDateBasis").asText(null);
        if (EFFECTIVE_DATE_AFTER_TRAINING.equals(value) || EFFECTIVE_DATE_AFTER_PUBLISH.equals(value)) {
            return value;
        }
        return EFFECTIVE_DATE_AFTER_APPROVAL;
    }

    /** Calendar days added to the basis event to get the Effective Date (0-365, default 0 = same day). Legacy
     *  single setting; see {@link #getEffectiveDateBasis()}. */
    @Transactional(readOnly = true)
    public int getEffectiveDateOffsetDays() {
        int value = getDaysDocumentsConfig("effectiveDateOffsetDays", 0);
        return value >= 0 && value <= 365 ? value : 0;
    }

    /**
     * What event the Effective Date is counted from, split by whether the revision's document was
     * flagged "Requires Training" at creation (a per-document decision the user makes when the
     * document is created, not editable afterward). A Non-Required-Training document is never
     * offered AFTER_TRAINING -- there is no training completion event to count from -- so an
     * invalid/legacy value for that case falls back to AFTER_APPROVAL, not AFTER_TRAINING.
     * Falls back to the legacy single {@link #getEffectiveDateBasis()} setting when the split key was
     * never saved (pre-split installs), so existing configuration is not silently reset.
     */
    @Transactional(readOnly = true)
    public String getEffectiveDateBasis(boolean requiresTraining) {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        String key = requiresTraining ? "effectiveDateBasisTrainingRequired" : "effectiveDateBasisTrainingNotRequired";
        String value = readOptionalText(documents, key);
        if (value == null) {
            // SOP.0001 5.3.3: with nothing saved, a revision with training is effective on its training completion date
            value = requiresTraining && readOptionalText(documents, "effectiveDateBasis") == null ? EFFECTIVE_DATE_AFTER_TRAINING : getEffectiveDateBasis();
        }
        java.util.Set<String> allowed = requiresTraining
                ? java.util.Set.of(EFFECTIVE_DATE_AFTER_APPROVAL, EFFECTIVE_DATE_AFTER_TRAINING, EFFECTIVE_DATE_AFTER_PUBLISH)
                : java.util.Set.of(EFFECTIVE_DATE_AFTER_APPROVAL, EFFECTIVE_DATE_AFTER_PUBLISH);
        return allowed.contains(value) ? value : EFFECTIVE_DATE_AFTER_APPROVAL;
    }

    /** Calendar days added to the basis event, split by Required/Non-Required Training; see
     *  {@link #getEffectiveDateBasis(boolean)}. Falls back to the legacy single
     *  {@link #getEffectiveDateOffsetDays()} setting when the split key was never saved. */
    @Transactional(readOnly = true)
    public int getEffectiveDateOffsetDays(boolean requiresTraining) {
        String key = requiresTraining ? "effectiveDateOffsetDaysTrainingRequired" : "effectiveDateOffsetDaysTrainingNotRequired";
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        JsonNode value = documents == null ? null : documents.get(key);
        if (value == null || value.isNull() || !value.isIntegralNumber()) {
            return getEffectiveDateOffsetDays();
        }
        int days = value.asInt(0);
        return days >= 0 && days <= 365 ? days : 0;
    }

    private String readOptionalText(JsonNode documents, String key) {
        JsonNode node = documents == null ? null : documents.get(key);
        return node == null || node.isNull() ? null : node.asText(null);
    }

    private int getDaysDocumentsConfig(String key, int defaultDays) {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        JsonNode value = documents == null ? null : documents.get(key);
        if (value == null || value.isNull() || !value.isIntegralNumber()) {
            return defaultDays;
        }
        int days = value.asInt(defaultDays);
        return days >= 0 && days <= 365 ? days : defaultDays;
    }

    @Transactional(readOnly = true)
    public boolean isParallelReviewEnabled() {
        return getBooleanDocumentsConfig("parallelReviewEnabled");
    }

    /**
     * Whether the configured Reviewer/Approver sequence still gates "who may act right now" for
     * this participant type -- {@code false} once the Parallel Review switch is on. Approvers are
     * always sequence-gated (the system allows exactly one Approver, so there is no Parallel
     * Approval option). Single source of truth for the REVIEWER/APPROVER branching that
     * RevisionWorkflowAuthorizationService#isPendingReviewer/isPendingApprover (read-time capability
     * check, against the generic {@code workflow_participants} table) and
     * RevisionService#requirePendingParticipant (mutation-time re-check, against
     * {@code revision_workflow_participants}) each re-derive against their own participant table --
     * this only centralizes the shared "is sequence enforced" business rule, not the two tables
     * themselves, which remain intentionally separate data sources.
     */
    @Transactional(readOnly = true)
    public boolean isSequenceEnforcedForParticipantType(String participantType) {
        if ("REVIEWER".equalsIgnoreCase(participantType)) {
            return !isParallelReviewEnabled();
        }
        return true;
    }

    private boolean getBooleanDocumentsConfig(String key) {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return false;
        }
        JsonNode value = documents.get(key);
        return value != null && value.isBoolean() && value.asBoolean(false);
    }

    @Transactional(readOnly = true)
    public boolean isDocumentWatermarkEnabled() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return true;
        }
        JsonNode value = documents.get("enableWatermark");
        return value == null || value.isNull() || value.asBoolean(true);
    }

    /** The administrator address of the general configuration, or null when it is empty. */
    @Transactional(readOnly = true)
    public String getAdminEmail() {
        JsonNode general = requireConfiguration().getGeneralConfig();
        if (general == null) {
            return null;
        }
        JsonNode value = general.get("adminEmail");
        return value == null || value.isNull() || value.asText().isBlank() ? null : value.asText().trim();
    }

    @Transactional(readOnly = true)
    public boolean isMaintenanceModeEnabled() {
        JsonNode value = repository.findMaintenanceModeJson(DEFAULT_CONFIG_KEY).map(this::readJson).orElseGet(() -> {
            JsonNode general = requireConfiguration().getGeneralConfig(); // no row yet: it is created with the defaults
            return general == null ? null : general.get("maintenanceMode");
        });
        return value != null && !value.isNull() && value.asBoolean(false);
    }

    private JsonNode readJson(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (com.fasterxml.jackson.core.JsonProcessingException unreadable) {
            throw new IllegalStateException("A stored setting is not readable JSON", unreadable);
        }
    }

    /** The Security settings alone, read fresh each time: the checks of a signed-in request must not load the whole configuration row. */
    private JsonNode securityOnly() {
        return repository.findSecurityConfig(DEFAULT_CONFIG_KEY).orElseGet(() -> requireConfiguration().getSecurityConfig());
    }

    @Transactional(readOnly = true)
    public int getDocumentMaxFileSizeMb() {
        JsonNode documents = requireConfiguration().getDocumentsConfig();
        if (documents == null) {
            return 25;
        }
        JsonNode value = documents.get("maxFileSizeMB");
        if (value == null || value.isNull() || !value.canConvertToInt()) {
            return 25;
        }
        int size = value.asInt(25);
        // Keep the domain setting aligned with Spring's multipart request ceiling.
        return Math.min(Math.max(size, 1), 100);
    }

    @Transactional
    public SecurityConfigurationResponse updateSecurityConfiguration(SecurityConfigurationRequest request) {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        // Same permission that already gates the broader /configurations/system endpoint, which
        // can set this exact securityConfig field wholesale -- this narrower endpoint used to be
        // gated more strictly (super-admin-only), which was inconsistent, not more secure.
        if (!permissionEvaluationService.hasPermission(currentUser, ConfigurationAuditPage.SECURITY.managePermission())) {
            throw new org.springframework.security.access.AccessDeniedException("Current user is not allowed to edit system configuration");
        }
        SystemConfiguration config = requireConfiguration();
        int previousTimeout = getSessionTimeoutMinutes(config);
        JsonNode previousSecurity = config.getSecurityConfig();
        ObjectNode securityConfig = config.getSecurityConfig() != null && config.getSecurityConfig().isObject()
                ? (ObjectNode) config.getSecurityConfig().deepCopy()
                : objectMapper.createObjectNode();
        securityConfig.put("sessionTimeoutMinutes", request.sessionTimeoutMinutes());
        config.setSecurityConfig(securityConfig);
        SystemConfiguration saved = repository.save(config);
        publishSecurityConfigInvalidationAfterCommit(previousSecurity, saved.getSecurityConfig());
        auditTrailService.logAs(
                currentUser,
                "SYSTEM_CONFIGURATION",
                "System Configuration",
                SYSTEM_CONFIG_AUDIT_ENTITY_ID,
                ACTION_SYSTEM_SECURITY_CONFIGURATION_UPDATED,
                String.valueOf(previousTimeout),
                String.valueOf(request.sessionTimeoutMinutes()),
                ACTION_SYSTEM_SECURITY_CONFIGURATION_UPDATED,
                List.of(
                        new AuditTrailChangeResponse("Session Timeout Minutes", String.valueOf(previousTimeout), String.valueOf(request.sessionTimeoutMinutes()))
                )
        );
        sendPreferenceUpdateNotification(
                "Security settings updated",
                summarizeConfigFromSections(config.getGeneralConfig(), config.getSecurityConfig(), config.getDocumentsConfig(), config.getNotificationsConfig(), config.getIntegrationsConfig(), config.getFeaturesConfig()),
                "Session Timeout=" + request.sessionTimeoutMinutes() + " minutes"
        );
        return new SecurityConfigurationResponse(getSessionTimeoutMinutes(saved), isSessionTimeoutEnabled(saved));
    }

    /** The days read in-app notifications are kept: 0 (for ever), or from 30 to 3650 days. Empty leaves the default (180). */
    static void validateNotificationRetention(JsonNode notifications) {
        if (notifications == null) return;
        JsonNode days = notifications.path("inAppRetentionDays");
        if (days.isMissingNode() || days.isNull()) return;
        if (!days.isInt() || (days.asInt() != 0 && (days.asInt() < NotificationRetentionScheduler.MIN_DAYS || days.asInt() > NotificationRetentionScheduler.MAX_DAYS))) {
            throw new IllegalArgumentException("Keep read in-app notifications for 0 (for ever) or for " + NotificationRetentionScheduler.MIN_DAYS + " to "
                    + NotificationRetentionScheduler.MAX_DAYS + " days.");
        }
    }

    public SystemConfiguration requireConfiguration() {
        SystemConfiguration config = repository.findByConfigKey(DEFAULT_CONFIG_KEY)
                .orElseGet(() -> repository.save(buildDefaultConfiguration()));
        return migrateFeaturesIfNecessary(config);
    }

    private SystemConfiguration migrateFeaturesIfNecessary(SystemConfiguration config) {
        JsonNode features = config.getFeaturesConfig();
        boolean needsMigration = features == null || !features.isArray();
        if (!needsMigration) {
            for (JsonNode f : features) {
                if (isRetiredModuleFeature(f.path("id").asText())) {
                    needsMigration = true;
                    break;
                }
            }
        }

        if (needsMigration) {
            boolean oldEdmsEnabled = true;
            boolean oldTmsEnabled = true;
            boolean oldQualityEnabled = false;

            if (features != null && features.isArray()) {
                for (JsonNode f : features) {
                    String id = f.path("id").asText();
                    boolean enabled = f.path("enabled").asBoolean(true);
                    if ("feat-001".equals(id)) {
                        oldEdmsEnabled = enabled;
                    } else if ("feat-002".equals(id)) {
                        oldTmsEnabled = enabled;
                    } else if ("feat-003".equals(id)) {
                        oldQualityEnabled = enabled;
                    }
                }
            }

            JsonNode defaultFeatures = filterCurrentModuleFeatures(features);
            if (defaultFeatures == null || !defaultFeatures.isArray() || defaultFeatures.isEmpty()) {
                defaultFeatures = buildDefaultFeaturesJson();
            }
            if (defaultFeatures.isArray()) {
                for (JsonNode f : defaultFeatures) {
                    if (f instanceof ObjectNode) {
                        ObjectNode obj = (ObjectNode) f;
                        String id = obj.path("id").asText();
                        if ("feat-edms".equals(id)) {
                            obj.put("enabled", oldEdmsEnabled);
                        } else if ("feat-tms".equals(id)) {
                            obj.put("enabled", oldTmsEnabled);
                        } else if ("feat-quality".equals(id)) {
                            obj.put("enabled", oldQualityEnabled);
                        }
                    }
                }
            }
            config.setFeaturesConfig(defaultFeatures);
            config = repository.save(config);
        }
        return config;
    }

    private boolean isRetiredModuleFeature(String id) {
        return "feat-my-tasks".equals(id)
                || id.startsWith("feat-tms-")
                || "feat-edms-archive".equals(id)
                || id.startsWith("feat-quality")
                || id.startsWith("feat-operations")
                || id.startsWith("feat-regulatory");
    }

    private JsonNode filterCurrentModuleFeatures(JsonNode features) {
        if (features == null || !features.isArray()) {
            return features;
        }
        ArrayNode filtered = objectMapper.createArrayNode();
        for (JsonNode feature : features) {
            if (!isRetiredModuleFeature(feature.path("id").asText())) {
                filtered.add(feature);
            }
        }
        return filtered;
    }

    private JsonNode buildDefaultFeaturesJson() {
        JsonNode defaults = filterCurrentModuleFeatures(parse("""
            [
              {
                "id": "feat-dashboard",
                "name": "Dashboard",
                "description": "Real-time charts, metrics, and summary views.",
                "enabled": true,
                "category": "Core"
              },
              {
                "id": "feat-my-tasks",
                "name": "My Tasks",
                "description": "Personal inbox for tasks, workflows, and training assignments.",
                "enabled": true,
                "category": "Core"
              },
              {
                "id": "feat-notifications",
                "name": "Notifications",
                "description": "Real-time email and in-app system notifications.",
                "enabled": true,
                "category": "Core"
              },
              {
                "id": "feat-edms",
                "name": "Electronic Document Management (EDMS)",
                "description": "Core module for document lifecycle management, versioning, and controlled access.",
                "enabled": true,
                "category": "Core"
              },
              {
                "id": "feat-edms-kb",
                "name": "Knowledge Base",
                "description": "Access public knowledge base and document repository.",
                "enabled": true,
                "category": "Core",
                "parentId": "feat-edms"
              },
              {
                "id": "feat-edms-owned",
                "name": "Documents Owned By Me",
                "description": "Manage documents owned by the logged-in user.",
                "enabled": true,
                "category": "Core",
                "parentId": "feat-edms"
              },
              {
                "id": "feat-edms-all",
                "name": "All Documents",
                "description": "Administrative list of all system documents.",
                "enabled": true,
                "category": "Core",
                "parentId": "feat-edms"
              },
              {
                "id": "feat-edms-revisions",
                "name": "Document Revisions",
                "description": "Track draft documents, revisions, and approval workflows.",
                "enabled": true,
                "category": "Core",
                "parentId": "feat-edms"
              },
              {
                "id": "feat-edms-copies",
                "name": "Controlled Copies",
                "description": "Track and distribute paper/PDF controlled copies.",
                "enabled": true,
                "category": "Core",
                "parentId": "feat-edms"
              },
              {
                "id": "feat-tms",
                "name": "Training Management System (TMS)",
                "description": "Manage employee training records, curriculum, and compliance tracking.",
                "enabled": true,
                "category": "Core"
              },
              {
                "id": "feat-quality",
                "name": "Quality Processes",
                "description": "Quality events and deviation handling workflows.",
                "enabled": true,
                "category": "Quality"
              },
              {
                "id": "feat-quality-deviations",
                "name": "Deviations & NCs",
                "description": "Report and investigate deviations and non-conformances.",
                "enabled": true,
                "category": "Quality",
                "parentId": "feat-quality"
              },
              {
                "id": "feat-quality-capa",
                "name": "CAPA Management",
                "description": "Corrective and Preventive Action plans.",
                "enabled": true,
                "category": "Quality",
                "parentId": "feat-quality"
              },
              {
                "id": "feat-quality-change",
                "name": "Change Controls",
                "description": "Manage structural and operational changes.",
                "enabled": true,
                "category": "Quality",
                "parentId": "feat-quality"
              },
              {
                "id": "feat-quality-complaints",
                "name": "Complaints Management",
                "description": "Track customer quality feedback and complaints.",
                "enabled": true,
                "category": "Quality",
                "parentId": "feat-quality"
              },
              {
                "id": "feat-quality-risk",
                "name": "Risk Management (FMEA)",
                "description": "Tools for proactive risk assessment and mitigation.",
                "enabled": true,
                "category": "Quality",
                "parentId": "feat-quality"
              },
              {
                "id": "feat-operations",
                "name": "Operations Management",
                "description": "Modules for physical and supplier operations.",
                "enabled": true,
                "category": "Operations"
              },
              {
                "id": "feat-operations-equipment",
                "name": "Equipment Management",
                "description": "Track instruments, calibrations, and maintenance schedules.",
                "enabled": true,
                "category": "Operations",
                "parentId": "feat-operations"
              },
              {
                "id": "feat-operations-supplier",
                "name": "Supplier Management",
                "description": "Evaluate vendor quality, approvals, and performance.",
                "enabled": true,
                "category": "Operations",
                "parentId": "feat-operations"
              },
              {
                "id": "feat-operations-product",
                "name": "Product Management",
                "description": "Monitor product master data and specifications.",
                "enabled": true,
                "category": "Operations",
                "parentId": "feat-operations"
              },
              {
                "id": "feat-regulatory",
                "name": "Regulatory Track",
                "description": "Regulatory files and compliance reporting.",
                "enabled": true,
                "category": "Regulatory"
              },
              {
                "id": "feat-regulatory-management",
                "name": "Regulatory Management",
                "description": "Track regulatory submissions, approvals, and correspondences.",
                "enabled": true,
                "category": "Regulatory",
                "parentId": "feat-regulatory"
              },
              {
                "id": "feat-system-reports",
                "name": "Reports",
                "description": "Generate templates, history, and scheduled reports.",
                "enabled": true,
                "category": "System"
              },
              {
                "id": "feat-system-audit-trail",
                "name": "Audit Trail",
                "description": "Chronological list of all system modifications.",
                "enabled": true,
                "category": "System"
              },
              {
                "id": "feat-system-admin",
                "name": "System Administration",
                "description": "Manage users, roles, configurations, and system info.",
                "enabled": true,
                "category": "System"
              },
              {
                "id": "feat-system-settings",
                "name": "Application Settings",
                "description": "System dictionary lists and email template definitions.",
                "enabled": true,
                "category": "System"
              },
              {
                "id": "feat-system-preferences",
                "name": "Preferences",
                "description": "Configure personal user settings and local displays.",
                "enabled": true,
                "category": "System"
              }
            ]
            """));
        return defaults;
    }

    @Transactional(readOnly = true)
    public boolean isFeatureEnabled(String featureId) {
        if (featureId == null || featureId.isBlank()) {
            return false;
        }
        SystemConfiguration config = requireConfiguration();
        JsonNode features = config.getFeaturesConfig();
        if (features == null || !features.isArray()) {
            return false;
        }
        return checkFeature(features, featureId);
    }

    private boolean checkFeature(JsonNode features, String id) {
        JsonNode featureNode = null;
        for (JsonNode f : features) {
            if (id.equals(f.path("id").asText())) {
                featureNode = f;
                break;
            }
        }
        if (featureNode == null) {
            return false;
        }

        boolean enabled = featureNode.path("enabled").asBoolean(false);
        if (!enabled) {
            return false;
        }

        String parentId = featureNode.path("parentId").asText(null);
        if (parentId != null && !parentId.isBlank()) {
            return checkFeature(features, parentId);
        }

        return true;
    }

    private SystemConfiguration buildDefaultConfiguration() {
        SystemConfiguration config = new SystemConfiguration();
        config.setConfigKey(DEFAULT_CONFIG_KEY);
        config.setGeneralConfig(parse("""
            {
              "systemName": "EQMS Enterprise",
              "systemDisplayName": "EQMS - Quality Management System",
              "systemLogo": "/assets/logo.png",
              "systemFavicon": "/assets/favicon.ico",
              "adminEmail": "admin@example.com",
              "maintenanceMode": false,
              "dateTimeFormat": "DD/MM/YYYY HH:mm:ss",
              "timeZone": "Asia/Ho_Chi_Minh",
              "backupSettings": {},
              "locale": {
                "language": "en",
                "numberFormat": "en-US",
                "currencyCode": "USD",
                "firstDayOfWeek": "monday"
              },
              "appearance": {
                "theme": "light",
                "primaryColor": "emerald",
                "compactMode": false,
                "showBreadcrumbs": true,
                "sidebarDefaultCollapsed": false,
                "animationsEnabled": true
              }
            }
            """));
        config.setSecurityConfig(parse("""
            {
              "passwordMinLength": 12,
              "requireSpecialChars": true,
              "requireNumbers": true,
              "requireUppercase": true,
              "requireLowercase": true,
              "passwordExpiryDays": 90,
              "enablePasswordExpiry": true,
              "preventPasswordReuse": true,
              "passwordHistoryCount": 5,
              "sessionTimeoutMinutes": 30,
              "sessionMaxLifetimeHours": 12,
              "requireMfaOnUnlock": true,
              "enable2FA": true,
              "enableAccountLockout": true,
              "maxLoginAttempts": 5,
              "maxSignatureAttempts": 5,
              "maxConcurrentSessions": 0,
              "mfaSetupCodeMinutes": 10,
              "mfaSetupMaxAttempts": 5,
              "mfaSetupCountsTowardLockout": true
            }
            """));
        config.setDocumentsConfig(parse("""
            {
              "enableWatermark": true,
              "allowDownload": false,
              "maxFileSizeMB": 25,
              "revisionNumberSeed": "0.0.1"
            }
            """));
        config.setNotificationsConfig(parse("""
            {
              "enableEmailNotifications": true,
              "enableInAppNotifications": true,
              "enableTelegramNotifications": false,
              "enableWhatsAppNotifications": false,
              "emailDigestFrequency": "daily",
              "publicAppUrl": "http://localhost:3000",
              "emailConfig": {
                "smtpHost": "smtp.gmail.com",
                "smtpPort": 587,
                "smtpUsername": "noreply@example.com",
                "smtpPassword": "••••••••••••",
                "senderEmail": "noreply@example.com",
                "senderName": "EQMS Notification",
                "useSSL": true
              },
              "telegramConfig": {
                "botToken": "",
                "chatId": ""
              },
              "whatsappConfig": {
                "phoneNumberId": "",
                "accessToken": "",
                "businessAccountId": ""
              },
              "smsConfig": {
                "enableSms": false,
                "provider": "twilio",
                "accountSid": "",
                "authToken": "",
                "fromNumber": "",
                "rateLimitPerHour": 100
              },
              "enableCustomTemplates": false,
              "templates": [],
              "triggers": {
                "documentApproval": true,
                "taskAssignment": true,
                "systemAlerts": true,
                "capaDue": true
              }
            }
            """));
        String integrationsConfigJson = String.format(Locale.ROOT, """
            {
              "storage": {
                "provider": "minio",
                "minioEndpoint": "%s",
                "minioBucket": "%s",
                "minioAccessKeyId": "%s",
                "minioSecretAccessKey": "%s",
                "basePath": "",
                "documentsPrefix": "%s",
                "controlledCopiesPrefix": "%s",
                "templatesPrefix": "%s",
                "trainingPrefix": "%s",
                "auditPrefix": "%s",
                "tempPrefix": "%s",
                "minioRetentionYears": %d,
                "enableCdn": false,
                "cdnUrl": ""
              }
            }
            """,
                defaultMinioEndpoint,
                defaultMinioBucket,
                defaultMinioAccessKeyId,
                defaultMinioSecretAccessKey,
                defaultMinioDocumentsPrefix,
                defaultMinioControlledCopiesPrefix,
                defaultMinioTemplatesPrefix,
                defaultMinioTrainingPrefix,
                defaultMinioAuditPrefix,
                defaultMinioTempPrefix,
                Math.max(defaultMinioRetentionYears, 1)
        );
        config.setIntegrationsConfig(parse(integrationsConfigJson));
        config.setFeaturesConfig(buildDefaultFeaturesJson());
        return config;
    }

    @org.springframework.beans.factory.annotation.Autowired
    private OnlyOfficeConfigurationService onlyOfficeConfigurationService;

    private SystemConfigurationResponse toResponse(SystemConfiguration config) {
        return new SystemConfigurationResponse(
                onlyOfficeConfigurationService.sanitizeGeneralConfigForResponse(config.getGeneralConfig()),
                config.getSecurityConfig(),
                config.getDocumentsConfig(),
                config.getNotificationsConfig(),
                sanitizeIntegrationsConfigForResponse(config.getIntegrationsConfig()),
                config.getFeaturesConfig()
        );
    }

    /**
     * Masks secret material (MinIO secret access key, LDAP bind password) before the
     * integrations configuration is sent to the frontend. Never return this raw config
     * to a client - use this method for every response path.
     */
    private JsonNode sanitizeIntegrationsConfigForResponse(JsonNode integrationsConfig) {
        if (!(integrationsConfig instanceof ObjectNode integrationsObject)) {
            return integrationsConfig;
        }
        ObjectNode copy = integrationsObject.deepCopy();

        ObjectNode storage = childObject(copy, "storage");
        if (storage != null) {
            String secret = text(storage, "minioSecretAccessKey");
            storage.put("minioSecretAccessKeyConfigured", org.springframework.util.StringUtils.hasText(secret));
            storage.put("minioSecretAccessKey", org.springframework.util.StringUtils.hasText(secret) ? SECRET_MASK : "");
        }

        ObjectNode ldap = childObject(copy, "ldap");
        if (ldap != null) {
            String bindPassword = text(ldap, "bindPassword");
            ldap.put("bindPasswordConfigured", org.springframework.util.StringUtils.hasText(bindPassword));
            ldap.put("bindPassword", org.springframework.util.StringUtils.hasText(bindPassword) ? SECRET_MASK : "");
        }

        ObjectNode sso = childObject(copy, "sso");
        if (sso != null) {
            String certificate = text(sso, "certificate");
            sso.put("certificateConfigured", org.springframework.util.StringUtils.hasText(certificate));
            sso.put("certificate", org.springframework.util.StringUtils.hasText(certificate) ? SECRET_MASK : "");
        }

        return copy;
    }

    /**
     * Reconciles an incoming integrations config from the UI with the existing stored one,
     * so that a masked placeholder (SECRET_MASK) submitted back by the frontend does not
     * overwrite the real MinIO secret key / LDAP bind password / SSO certificate in storage.
     */
    private JsonNode mergeIntegrationsConfigForStorage(JsonNode incomingIntegrations, JsonNode existingIntegrations) {
        if (!(incomingIntegrations instanceof ObjectNode incomingObject)) {
            return incomingIntegrations;
        }
        ObjectNode merged = existingIntegrations instanceof ObjectNode existingObject
                ? existingObject.deepCopy()
                : objectMapper.createObjectNode();
        merged.setAll(incomingObject);

        mergeSecretField(merged, incomingObject, existingIntegrations, "storage", "minioSecretAccessKey");
        mergeSecretField(merged, incomingObject, existingIntegrations, "ldap", "bindPassword");
        mergeSecretField(merged, incomingObject, existingIntegrations, "sso", "certificate");

        return merged;
    }

    private void mergeSecretField(ObjectNode merged, ObjectNode incomingRoot, JsonNode existingRoot, String section, String field) {
        ObjectNode incomingSection = childObject(incomingRoot, section);
        if (incomingSection == null) {
            return;
        }
        JsonNode existingSectionNode = existingRoot == null ? null : existingRoot.get(section);
        ObjectNode existingSection = existingSectionNode instanceof ObjectNode existingObjectNode ? existingObjectNode : null;

        ObjectNode mergedSection = existingSection == null ? objectMapper.createObjectNode() : existingSection.deepCopy();
        mergedSection.setAll(incomingSection);

        String incomingValue = text(incomingSection, field);
        String existingValue = text(existingSection, field);
        String resolved = (org.springframework.util.StringUtils.hasText(incomingValue) && !SECRET_MASK.equals(incomingValue.trim()))
                ? incomingValue.trim()
                : existingValue;
        mergedSection.put(field, resolved == null ? "" : resolved);
        mergedSection.remove(field + "Configured");

        merged.set(section, mergedSection);
    }

    private ObjectNode childObject(JsonNode node, String field) {
        JsonNode child = node == null ? null : node.get(field);
        return child instanceof ObjectNode objectNode ? objectNode : null;
    }

    private String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    private JsonNode defaultIfNull(JsonNode incoming, JsonNode existing) {
        return incoming != null ? incoming : existing;
    }

    /**
     * Two screens (Configuration and Document Properties) write this section, and other features add keys of their own
     * (e.g. pdfPreview). A shallow merge keeps every key the caller did not send instead of silently dropping it.
     */
    private JsonNode mergeDocumentsConfig(JsonNode incoming, JsonNode existing) {
        if (incoming == null) {
            return existing;
        }
        if (!incoming.isObject() || existing == null || !existing.isObject()) {
            return incoming;
        }
        com.fasterxml.jackson.databind.node.ObjectNode merged = ((com.fasterxml.jackson.databind.node.ObjectNode) existing).deepCopy();
        incoming.fields().forEachRemaining(entry -> merged.set(entry.getKey(), entry.getValue()));
        // These controls belonged to the retired PDF.js viewer. Do not retain
        // stale configuration that EmbedPDF neither exposes nor honours.
        JsonNode preview = merged.get("pdfPreview");
        if (preview instanceof com.fasterxml.jackson.databind.node.ObjectNode previewObject) {
            previewObject.remove(java.util.List.of("showPanTool", "showRotateControls", "showThemeSwitch"));
        }
        return merged;
    }

    /** Server-side limits for the Documents policy (the screens clamp too, but the API is also called directly). */
    /** Only the providers that really store files: MinIO, a NAS and the local folder. The cloud providers once offered were never connected. */
    static void validateStorageProvider(JsonNode integrations) {
        if (integrations == null) {
            return;
        }
        JsonNode provider = integrations.path("storage").path("provider");
        if (provider.isMissingNode() || provider.isNull() || provider.asText().isBlank()) {
            return;
        }
        if (!java.util.Set.of("local", "minio", "nas").contains(provider.asText().toLowerCase(Locale.ROOT))) {
            throw new IllegalArgumentException("The storage provider '" + provider.asText() + "' is not supported. Use MinIO, a NAS or the local server folder.");
        }
    }

    private void validateDocumentsConfig(JsonNode documents) {
        if (!documents.isObject()) {
            throw new IllegalArgumentException("Documents configuration must be an object");
        }
        requireIntInRange(documents, "maxFileSizeMB", 1, 100, "Max File Size (MB)");
        requireIntInRange(documents, "serialNumberDigits", 1, 9, "Serial Number digits");
        requireIntInRange(documents, "workflowReminderAfterDays", 0, 365, "Reminder days");
        requireIntInRange(documents, "workflowEscalationAfterDays", 0, 365, "Escalation days");
        requireIntInRange(documents, "knowledgePortalTopCount", 1, 20, "Knowledge portal list size");
        requireIntInRange(documents, "knowledgePortalViewsWindowDays", 1, 365, "Most Viewed window (days)");
        requireIntInRange(documents, "effectiveDateOffsetDays", 0, 365, "Effective Date offset");
        requireIntInRange(documents, "effectiveDateOffsetDaysTrainingRequired", 0, 365, "Effective Date offset (Required Training)");
        requireIntInRange(documents, "effectiveDateOffsetDaysTrainingNotRequired", 0, 365, "Effective Date offset (Non-Required Training)");
        requireIntInRange(documents, "defaultRetentionPeriodDays", 0, 36500, "Default retention period");
        JsonNode basisRequired = documents.get("effectiveDateBasisTrainingRequired");
        if (basisRequired != null && !basisRequired.isNull()
                && !java.util.Set.of(EFFECTIVE_DATE_AFTER_APPROVAL, EFFECTIVE_DATE_AFTER_TRAINING, EFFECTIVE_DATE_AFTER_PUBLISH).contains(basisRequired.asText())) {
            throw new IllegalArgumentException("Effective Date basis (Required Training) must be AFTER_APPROVAL, AFTER_TRAINING or AFTER_PUBLISH");
        }
        JsonNode basisNotRequired = documents.get("effectiveDateBasisTrainingNotRequired");
        if (basisNotRequired != null && !basisNotRequired.isNull()
                && !java.util.Set.of(EFFECTIVE_DATE_AFTER_APPROVAL, EFFECTIVE_DATE_AFTER_PUBLISH).contains(basisNotRequired.asText())) {
            throw new IllegalArgumentException("Effective Date basis (Non-Required Training) must be AFTER_APPROVAL or AFTER_PUBLISH");
        }
        JsonNode entryMode = documents.get("documentNumberEntryMode");
        if (entryMode != null && !entryMode.isNull()
                && (!entryMode.isTextual() || !java.util.Set.of("AUTO", "MANUAL").contains(entryMode.asText()))) {
            throw new IllegalArgumentException("Number entry mode must be AUTO or MANUAL");
        }
        JsonNode seed = documents.get("revisionNumberSeed");
        if (seed != null && !seed.isNull() && !java.util.Set.of("0.0.1", "0.1").contains(seed.asText())) {
            throw new IllegalArgumentException("Revision number seed must be 0.0.1 or 0.1");
        }
        JsonNode knowledgeMode = documents.get("knowledgeVisibilityMode");
        if (knowledgeMode != null && !knowledgeMode.isNull()
                && (!knowledgeMode.isTextual() || !KNOWLEDGE_VISIBILITY_MODES.contains(knowledgeMode.asText()))) {
            throw new IllegalArgumentException("Knowledge Base visibility must be one of " + new java.util.TreeSet<>(KNOWLEDGE_VISIBILITY_MODES));
        }
        for (String flag : java.util.List.of("enableWatermark", "allowDownload", "parallelReviewEnabled", "parallelApprovalEnabled",
                "retainVisibilityForRemovedAuthor", "retainVisibilityForRemovedCoAuthor",
                "retainVisibilityForRemovedReviewer", "retainVisibilityForRemovedApprover")) {
            JsonNode value = documents.get(flag);
            if (value != null && !value.isNull() && !value.isBoolean()) {
                throw new IllegalArgumentException(flag + " must be true or false");
            }
        }
        JsonNode pdfPreview = documents.get("pdfPreview");
        if (pdfPreview != null && !pdfPreview.isNull()) {
            if (!pdfPreview.isObject()) throw new IllegalArgumentException("PDF preview configuration must be an object");
            JsonNode text = pdfPreview.get("watermarkText");
            if (text != null && !text.isNull() && (!text.isTextual() || text.asText().trim().length() > 120)) {
                throw new IllegalArgumentException("PDF preview watermark text must be at most 120 characters");
            }
            for (String flag : java.util.List.of(
                    "watermarkShowViewerName", "watermarkShowOpenedAt", "watermarkShowEmployeeCode", "watermarkTiled",
                    "showThumbnailSidebar", "showSearch", "showPageNavigation",
                    "showZoomControls", "showFullScreen", "showInsertTools", "allowAnnotations",
                    "showOpenDocumentAction", "showCloseDocumentAction", "showSecurityAction",
                    "showScreenshotAction", "allowTextSelection")) {
                JsonNode value = pdfPreview.get(flag);
                if (value != null && !value.isNull() && !value.isBoolean()) throw new IllegalArgumentException(flag + " must be true or false");
            }
            JsonNode strength = pdfPreview.get("watermarkStrength");
            if (strength != null && !strength.isNull()
                    && (!strength.isTextual() || !java.util.Set.of("light", "standard", "strong").contains(strength.asText()))) {
                throw new IllegalArgumentException("PDF preview watermark strength must be light, standard, or strong");
            }
            JsonNode angle = pdfPreview.get("watermarkAngle");
            if (angle != null && !angle.isNull() && (!angle.isInt() || angle.asInt() < -90 || angle.asInt() > 90)) {
                throw new IllegalArgumentException("PDF preview watermark angle must be a whole number of degrees from -90 to 90");
            }
            JsonNode color = pdfPreview.get("watermarkColor");
            if (color != null && !color.isNull() && (!color.isTextual() || !color.asText().matches("^#[0-9A-Fa-f]{6}$"))) {
                throw new IllegalArgumentException("PDF preview watermark colour must be a hex colour such as #B3B3F5");
            }
            JsonNode defaultZoom = pdfPreview.get("defaultZoom");
            if (defaultZoom != null && !defaultZoom.isNull()
                    && (!defaultZoom.isTextual() || !java.util.Set.of("page-fit", "page-width", "actual-size").contains(defaultZoom.asText()))) {
                throw new IllegalArgumentException("PDF preview default zoom must be page-fit, page-width, or actual-size");
            }
        }
    }

    private static void requireIntInRange(JsonNode config, String key, int min, int max, String label) {
        JsonNode node = config.get(key);
        if (node == null || node.isNull()) {
            return;
        }
        if (!node.isInt() || node.asInt() < min || node.asInt() > max) {
            throw new IllegalArgumentException(label + " must be an integer between " + min + " and " + max);
        }
    }

    private static void requireIntegerBetween(JsonNode config, String key, String label, int min, int max) {
        JsonNode node = config.get(key);
        if (node == null || node.isNull()) return;
        if (!node.isIntegralNumber()) {
            throw new IllegalArgumentException(label + " must be an integer");
        }
        int value = node.asInt();
        if (value < min || value > max) {
            throw new IllegalArgumentException(label + " must be between " + min + " and " + max);
        }
    }

    private void validateSecurityConfig(JsonNode securityConfig) {
        JsonNode enabled = securityConfig == null ? null : securityConfig.get("sessionTimeoutEnabled");
        if (enabled != null && !enabled.isBoolean()) throw new IllegalArgumentException("Session timeout enabled must be true or false");
        if (securityConfig == null) {
            return;
        }
        JsonNode passwordMinLengthNode = securityConfig.get("passwordMinLength");
        if (passwordMinLengthNode != null && !passwordMinLengthNode.isNull()) {
            if (!passwordMinLengthNode.isNumber()) {
                throw new IllegalArgumentException("Minimum Password Length must be an integer");
            }
            int minLength = passwordMinLengthNode.asInt();
            if (minLength < 8 || minLength > 128) {
                throw new IllegalArgumentException("Minimum Password Length must be between 8 and 128");
            }
        }
        requireIntInRange(securityConfig, "minUniqueChars", 0, 64, "Minimum Unique Characters");
        requireIntInRange(securityConfig, "maxRepeatedChars", 0, 10, "Maximum Repeated Characters");
        requireIntInRange(securityConfig, "inactiveAccountDays", 0, 3650, "Inactive Account Threshold");
        requireIntInRange(securityConfig, "sessionMaxLifetimeHours", 0, 720, "Maximum Session Duration (Hours)");
        JsonNode unlockCode = securityConfig.get("requireMfaOnUnlock");
        if (unlockCode != null && !unlockCode.isBoolean()) throw new IllegalArgumentException("Verification code on unlock must be true or false");
        JsonNode passwordExpiryDaysNode = securityConfig.get("passwordExpiryDays");
        if (securityConfig.path("enablePasswordExpiry").asBoolean(false) || passwordExpiryDaysNode != null) {
            if (passwordExpiryDaysNode == null || passwordExpiryDaysNode.isNull()) {
                throw new IllegalArgumentException("Password Expiry Period is required when password expiration is enabled");
            }
            if (!passwordExpiryDaysNode.isNumber()) {
                throw new IllegalArgumentException("Password Expiry Period must be an integer");
            }
            int expiryDays = passwordExpiryDaysNode.asInt();
            if (expiryDays < 30 || expiryDays > 365) {
                throw new IllegalArgumentException("Password Expiry Period must be between 30 and 365");
            }
        }
        JsonNode passwordHistoryCountNode = securityConfig.get("passwordHistoryCount");
        if (securityConfig.path("preventPasswordReuse").asBoolean(false) || passwordHistoryCountNode != null) {
            if (passwordHistoryCountNode == null || passwordHistoryCountNode.isNull()) {
                throw new IllegalArgumentException("Password History Count is required when password reuse prevention is enabled");
            }
            if (!passwordHistoryCountNode.isNumber()) {
                throw new IllegalArgumentException("Password History Count must be an integer");
            }
            int historyCount = passwordHistoryCountNode.asInt();
            if (historyCount < 3 || historyCount > 24) {
                throw new IllegalArgumentException("Password History Count must be between 3 and 24");
            }
        }
        JsonNode sessionTimeoutNode = securityConfig.get("sessionTimeoutMinutes");
        if (sessionTimeoutNode != null && !sessionTimeoutNode.isNull()) {
            if (!sessionTimeoutNode.isNumber()) {
                throw new IllegalArgumentException("Session Timeout (Minutes) must be an integer");
            }
            int value = sessionTimeoutNode.asInt();
            if (value < 1 || value > 1440) {
                throw new IllegalArgumentException("Session Timeout (Minutes) must be between 1 and 1440");
            }
        }
        JsonNode maxLoginAttemptsNode = securityConfig.get("maxLoginAttempts");
        if (maxLoginAttemptsNode != null && !maxLoginAttemptsNode.isNull()) {
            if (!maxLoginAttemptsNode.isNumber()) {
                throw new IllegalArgumentException("Maximum Login Attempts must be an integer");
            }
            int maxLoginAttempts = maxLoginAttemptsNode.asInt();
            if (maxLoginAttempts < 3 || maxLoginAttempts > 10) {
                throw new IllegalArgumentException("Maximum Login Attempts must be between 3 and 10");
            }
        }
        JsonNode maxSignatureAttemptsNode = securityConfig.get("maxSignatureAttempts");
        if (maxSignatureAttemptsNode != null && !maxSignatureAttemptsNode.isNull()) {
            if (!maxSignatureAttemptsNode.isNumber()) {
                throw new IllegalArgumentException("Maximum Signature Attempts must be an integer");
            }
            int maxSignatureAttempts = maxSignatureAttemptsNode.asInt();
            if (maxSignatureAttempts < 3 || maxSignatureAttempts > 10) {
                throw new IllegalArgumentException("Maximum Signature Attempts must be between 3 and 10");
            }
        }
        // the setup of multi-factor authentication (DEC-SEC-2026-12-03-05)
        requireIntegerBetween(securityConfig, "mfaSetupCodeMinutes", "E-mail Setup Code Validity (Minutes)", 1, 60);
        requireIntegerBetween(securityConfig, "mfaSetupMaxAttempts", "Maximum Wrong Codes Per Setup", 3, 10);
        JsonNode countsTowardLockoutNode = securityConfig.get("mfaSetupCountsTowardLockout");
        if (countsTowardLockoutNode != null && !countsTowardLockoutNode.isNull() && !countsTowardLockoutNode.isBoolean()) {
            throw new IllegalArgumentException("Count wrong setup codes toward Account Lockout must be true or false");
        }
        JsonNode maxConcurrentSessionsNode = securityConfig.get("maxConcurrentSessions");
        if (maxConcurrentSessionsNode != null && !maxConcurrentSessionsNode.isNull()) {
            if (!maxConcurrentSessionsNode.isNumber()) {
                throw new IllegalArgumentException("Maximum Concurrent Sessions must be an integer");
            }
            int maxConcurrentSessions = maxConcurrentSessionsNode.asInt();
            if (maxConcurrentSessions < 0 || maxConcurrentSessions > 10) {
                throw new IllegalArgumentException("Maximum Concurrent Sessions must be between 0 and 10");
            }
        }

    }

    private String summarizeConfig(SystemConfiguration config) {
        if (config == null) {
            return null;
        }
        String displayName = config.getGeneralConfig() == null ? null : textValue(config.getGeneralConfig(), "systemDisplayName");
        String sessionTimeout = config.getSecurityConfig() == null ? null : textValue(config.getSecurityConfig(), "sessionTimeoutMinutes");
        return "Display Name=" + safe(displayName) + "; Session Timeout=" + safe(sessionTimeout) + " minutes";
    }

    private String summarizeConfigFromSections(
            JsonNode general,
            JsonNode security,
            JsonNode documents,
            JsonNode notifications,
            JsonNode integrations,
            JsonNode features
    ) {
        String displayName = general == null ? null : textValue(general, "systemDisplayName");
        String sessionTimeout = security == null ? null : textValue(security, "sessionTimeoutMinutes");
        String documentsState = documents == null ? null : (documents.path("enableWatermark").asBoolean(true) ? "Watermark Enabled" : "Watermark Disabled");
        String notificationsState = notifications == null ? null : (notifications.path("enableEmailNotifications").asBoolean(false) ? "Email Notifications Enabled" : "Email Notifications Disabled");
        return "Display Name=" + safe(displayName)
                + "; Session Timeout=" + safe(sessionTimeout) + " minutes"
                + "; Documents=" + safe(documentsState)
                + "; Notifications=" + safe(notificationsState)
                + "; Integrations=" + (integrations == null ? "" : "Configured")
                + "; Features=" + (features == null ? "" : "Configured");
    }

    /** The settings that changed, grouped by the page of Configuration that shows them (empty when nothing differs), in the order of the pages. */
    private Map<ConfigurationAuditPage, List<AuditTrailChangeResponse>> buildConfigurationChanges(
            JsonNode previousGeneral,
            JsonNode previousSecurity,
            JsonNode previousDocuments,
            JsonNode previousNotifications,
            JsonNode previousIntegrations,
            JsonNode previousFeatures,
            SystemConfiguration current
    ) {
        Map<ConfigurationAuditPage, List<AuditTrailChangeResponse>> changes = new java.util.EnumMap<>(ConfigurationAuditPage.class);
        addConfigurationChanges(changes, "General", sanitizeForAudit(sanitizeGeneralForAudit(previousGeneral)), sanitizeForAudit(sanitizeGeneralForAudit(current.getGeneralConfig())));
        addConfigurationChanges(changes, "Security", sanitizeForAudit(previousSecurity), sanitizeForAudit(current.getSecurityConfig()));
        addConfigurationChanges(changes, "Documents", sanitizeForAudit(previousDocuments), sanitizeForAudit(current.getDocumentsConfig()));
        addConfigurationChanges(changes, "Notifications", sanitizeForAudit(previousNotifications), sanitizeForAudit(current.getNotificationsConfig()));
        addConfigurationChanges(changes, "Integrations", sanitizeForAudit(previousIntegrations), sanitizeForAudit(current.getIntegrationsConfig()));
        addConfigurationChanges(changes, "Features", sanitizeForAudit(previousFeatures), sanitizeForAudit(current.getFeaturesConfig()));
        return changes;
    }

    /** One audit row per setting that really changed (never a whole section), named by its path, e.g. "General > Appearance > Primary Color", under the page that shows it. */
    static void addConfigurationChanges(Map<ConfigurationAuditPage, List<AuditTrailChangeResponse>> changes, String section, JsonNode previous, JsonNode next) {
        Map<String, String> before = new java.util.LinkedHashMap<>();
        Map<String, String> after = new java.util.LinkedHashMap<>();
        flattenForAudit("", previous, before);
        flattenForAudit("", next, after);
        java.util.Set<String> paths = new java.util.LinkedHashSet<>(before.keySet());
        paths.addAll(after.keySet());
        for (String path : paths) {
            String was = before.getOrDefault(path, "");
            String now = after.getOrDefault(path, "");
            if (!was.equals(now)) {
                changes.computeIfAbsent(ConfigurationAuditPage.of(section, path), page -> new ArrayList<>())
                        .add(new AuditTrailChangeResponse(section + " > " + humanizeAuditPath(path), was, now));
            }
        }
    }

    /** Leaves of a configuration section by path. Lists of objects that have an "id" are compared item by item; any other list is one value. */
    static void flattenForAudit(String path, JsonNode node, Map<String, String> out) {
        if (node == null || node.isNull() || node.isMissingNode()) return;
        if (node.isObject()) {
            node.fieldNames().forEachRemaining(name -> flattenForAudit(path.isEmpty() ? name : path + "." + name, node.get(name), out));
        } else if (node.isArray() && !node.isEmpty() && isListOfIdentified(node)) {
            for (JsonNode item : node) {
                flattenForAudit(path + "[" + item.get("id").asText() + "]", item, out);
            }
        } else if (node.isArray()) {
            out.put(path, auditText(node.toString()));
        } else {
            out.put(path, auditText(node.asText()));
        }
    }

    private static boolean isListOfIdentified(JsonNode array) {
        for (JsonNode item : array) {
            if (!item.isObject() || !item.path("id").isValueNode() || item.path("id").asText().isBlank()) return false;
        }
        return true;
    }

    /** A picture or any very long text is named by its size and fingerprint: the Audit Trail shows that it changed without storing or printing it. */
    private static String auditText(String text) {
        if (text == null) return "";
        if (text.startsWith("data:") || text.length() > 300) {
            String kind = text.startsWith("data:") ? text.substring(5, Math.max(5, Math.min(text.indexOf(';') < 0 ? text.length() : text.indexOf(';'), 40))) : "text";
            return "[" + kind + ", " + text.length() + " characters, sha256:" + ImageWatermarkService.sha256(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)).substring(0, 16) + "]";
        }
        return text;
    }

    static String humanizeAuditPath(String path) {
        StringBuilder result = new StringBuilder();
        for (String segment : path.split("\\.")) {
            int bracket = segment.indexOf('[');
            String name = bracket < 0 ? segment : segment.substring(0, bracket);
            String suffix = bracket < 0 ? "" : " " + segment.substring(bracket);
            String words = name.replaceAll("([a-z0-9])([A-Z])", "$1 $2");
            if (!words.isEmpty()) words = Character.toUpperCase(words.charAt(0)) + words.substring(1);
            if (result.length() > 0) result.append(" > ");
            result.append(words).append(suffix);
        }
        return result.toString();
    }

    private JsonNode sanitizeGeneralForAudit(JsonNode generalConfig) {
        if (generalConfig == null || generalConfig.isNull()) {
            return null;
        }
        JsonNode sanitized = generalConfig.deepCopy();
        JsonNode watermark = sanitized.path("imageWatermark");
        if (watermark.isObject()) {
            // A custom watermark logo is a picture: the Audit Trail names it by its fingerprint, so a change of logo shows without storing the image again.
            watermark.fields().forEachRemaining(entry -> {
                JsonNode data = entry.getValue().path("logoData");
                if (data.isTextual() && !data.asText().isEmpty()) {
                    ((ObjectNode) entry.getValue()).put("logoData", "[custom logo sha256:" + ImageWatermarkService.sha256(data.asText().getBytes(java.nio.charset.StandardCharsets.UTF_8)).substring(0, 16) + "]");
                }
            });
        }
        return sanitized;
    }

    private JsonNode sanitizeForAudit(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        JsonNode copy = node.deepCopy();
        if (copy.isObject()) {
            redactSensitiveFields((ObjectNode) copy);
        } else if (copy.isArray()) {
            ArrayNode array = (ArrayNode) copy;
            for (int i = 0; i < array.size(); i++) {
                JsonNode child = array.get(i);
                if (child != null && child.isObject()) {
                    redactSensitiveFields((ObjectNode) child);
                }
            }
        }
        return copy;
    }

    private void redactSensitiveFields(ObjectNode objectNode) {
        objectNode.fieldNames().forEachRemaining(field -> {
            JsonNode value = objectNode.get(field);
            if (isSensitiveField(field)) {
                objectNode.put(field, "[redacted]");
                return;
            }
            if (value != null && value.isObject()) {
                redactSensitiveFields((ObjectNode) value);
            } else if (value != null && value.isArray()) {
                ArrayNode array = (ArrayNode) value;
                for (int i = 0; i < array.size(); i++) {
                    JsonNode child = array.get(i);
                    if (child != null && child.isObject()) {
                        redactSensitiveFields((ObjectNode) child);
                    }
                }
            }
        });
    }

    private boolean isSensitiveField(String fieldName) {
        if (fieldName == null) {
            return false;
        }
        String normalized = fieldName.toLowerCase(Locale.ROOT);
        return normalized.contains("password")
                || normalized.contains("secret")
                || normalized.contains("token")
                || normalized.contains("key")
                || normalized.contains("clientid")
                || normalized.contains("tenantid")
                || normalized.contains("accesskey")
                || normalized.contains("refresh");
    }

    private String textValue(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }

    private void requireText(JsonNode node, String field, String message) {
        String value = textValue(node, field);
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(message);
        }
    }

    public int getSessionTimeoutMinutes() {
        SystemConfiguration config = new SystemConfiguration(); // never saved: carries the Security settings to the two readers below
        config.setSecurityConfig(securityOnly());
        return isSessionTimeoutEnabled(config) ? getSessionTimeoutMinutes(config) : 0;
    }

    /** Hours after the sign-in at which a session ends, however active the person is. 0 switches the limit off; 12 when never set. */
    public static final int DEFAULT_SESSION_MAX_LIFETIME_HOURS = 12;

    public int getSessionMaxLifetimeHours() {
        JsonNode security = securityOnly();
        JsonNode value = security == null ? null : security.get("sessionMaxLifetimeHours");
        return value != null && value.isIntegralNumber() && value.canConvertToInt() && value.intValue() >= 0
                ? value.intValue() : DEFAULT_SESSION_MAX_LIFETIME_HOURS;
    }

    /** True only when an administrator switched the verification code off for unlocking; missing or unreadable keeps the code. */
    public boolean isUnlockCodeSwitchedOff() {
        JsonNode security = requireConfiguration().getSecurityConfig();
        JsonNode value = security == null ? null : security.get("requireMfaOnUnlock");
        return value != null && value.isBoolean() && !value.booleanValue();
    }

    private static boolean isSessionTimeoutEnabled(SystemConfiguration config) {
        JsonNode security = config.getSecurityConfig();
        JsonNode enabled = security == null ? null : security.get("sessionTimeoutEnabled");
        return enabled == null || !enabled.isBoolean() || enabled.booleanValue();
    }

    /** Days without a sign-in after which an account is flagged as inactive (SECURITY-AUTHORIZATION-REVIEW D5: flagged and reported only, never suspended by the system). 0 switches the flag off; 90 when never set. */
    public static final int DEFAULT_INACTIVE_ACCOUNT_DAYS = 90;

    @Transactional(readOnly = true)
    public int inactiveAccountDays() {
        JsonNode security = requireConfiguration().getSecurityConfig();
        JsonNode value = security == null ? null : security.get("inactiveAccountDays");
        return value != null && value.isIntegralNumber() && value.canConvertToInt() && value.intValue() >= 0 ? value.intValue() : DEFAULT_INACTIVE_ACCOUNT_DAYS;
    }

    @Transactional(readOnly = true)
    public boolean isMfaRequiredGlobally() {
        JsonNode security = requireConfiguration().getSecurityConfig();
        return security != null && security.path("enable2FA").asBoolean(false);
    }

    @Transactional(readOnly = true)
    public boolean isPasswordExpiryEnabled() {
        JsonNode security = securityOnly();
        return security != null && security.path("enablePasswordExpiry").asBoolean(false);
    }

    @Transactional(readOnly = true)
    public int getPasswordExpiryDays() {
        JsonNode security = securityOnly();
        if (security == null) {
            return 90;
        }
        JsonNode value = security.get("passwordExpiryDays");
        if (value == null || value.isNull()) {
            return 90;
        }
        try {
            int days = Integer.parseInt(value.asText());
            return days > 0 ? days : 90;
        } catch (NumberFormatException ex) {
            return 90;
        }
    }

    @Transactional(readOnly = true)
    public boolean isPasswordExpired(UserAccount user) {
        if (user == null) {
            return false;
        }
        if (user.isMustChangePassword()) {
            return true;
        }
        if (!isPasswordExpiryEnabled()) {
            return false;
        }
        Instant passwordChangedAt = user.getPasswordChangedAt();
        if (passwordChangedAt == null) {
            return true;
        }
        int expiryDays = getPasswordExpiryDays();
        if (expiryDays <= 0) {
            return false;
        }
        Instant expiryAt = passwordChangedAt.plusSeconds(expiryDays * 24L * 60L * 60L);
        return !expiryAt.isAfter(Instant.now());
    }

    private int getSessionTimeoutMinutes(SystemConfiguration config) {
        String sessionTimeout = config.getSecurityConfig() == null ? null : textValue(config.getSecurityConfig(), "sessionTimeoutMinutes");
        try {
            int value = sessionTimeout == null ? 30 : Integer.parseInt(sessionTimeout);
            return value > 0 ? value : 30;
        } catch (NumberFormatException ex) {
            return 30;
        }
    }

    private void sendPreferenceUpdateNotification(String section, String previousSummary, String currentSummary) {
        try {
            UserAccount currentUser = currentUserService.requireCurrentUser();
            if (currentUser == null || currentUser.getEmail() == null || currentUser.getEmail().isBlank()) {
                return;
            }
            emailNotificationService.sendPreferenceNotification(
                    currentUser,
                    emailNotificationService.buildPreferenceVariables(
                            currentUser,
                            currentUser,
                            section,
                            "Save Changes",
                            buildPreferenceComment(previousSummary, currentSummary),
                            Map.of(
                                    "previousValue", previousSummary == null ? "" : previousSummary,
                                    "newValue", currentSummary == null ? "" : currentSummary
                            )
                    )
            );
        } catch (Exception ex) {
            // best effort only
        }
    }

    private String buildPreferenceComment(String previousSummary, String currentSummary) {
        if (previousSummary == null && currentSummary == null) {
            return "Preferences were updated";
        }
        if (previousSummary == null) {
            return currentSummary;
        }
        if (currentSummary == null) {
            return previousSummary;
        }
        return previousSummary + " -> " + currentSummary;
    }

    public com.eqms.dto.auth.PasswordPolicyResponse getPasswordPolicy() {
        JsonNode security = requireConfiguration().getSecurityConfig();
        if (security == null) {
            return new com.eqms.dto.auth.PasswordPolicyResponse(12, true, true, true, true, 0, 0, false, false, false, false, false, 0);
        }
        // Same defaults as AuthService.changePassword, which enforces the history check.
        boolean preventReuse = security.path("preventPasswordReuse").asBoolean(true);
        return new com.eqms.dto.auth.PasswordPolicyResponse(
                security.path("passwordMinLength").asInt(12),
                security.path("requireUppercase").asBoolean(true),
                security.path("requireLowercase").asBoolean(true),
                security.path("requireNumbers").asBoolean(true),
                security.path("requireSpecialChars").asBoolean(true),
                security.path("minUniqueChars").asInt(0),
                security.path("maxRepeatedChars").asInt(0),
                security.path("disallowSequentialChars").asBoolean(false),
                security.path("disallowCommonPasswords").asBoolean(false),
                security.path("disallowUserInfo").asBoolean(false),
                security.path("disallowWhitespace").asBoolean(false),
                preventReuse,
                preventReuse ? security.path("passwordHistoryCount").asInt(5) : 0
        );
    }

    private static final java.util.Set<String> COMMON_PASSWORDS = java.util.Set.of(
            "password", "password1", "password123", "passw0rd", "p@ssw0rd", "p@ssword", "admin", "admin123",
            "administrator", "welcome", "welcome1", "welcome123", "letmein", "qwerty", "qwerty123", "qwertyuiop",
            "abc123", "abcd1234", "iloveyou", "monkey", "dragon", "master", "login", "changeme", "changeme123",
            "123456", "1234567", "12345678", "123456789", "1234567890", "111111", "000000", "123123", "654321",
            "trustno1", "sunshine", "football", "baseball", "superman", "internet", "eqms", "eqms123");

    public void validatePasswordPolicy(String password) {
        validatePasswordPolicy(password, null);
    }

    /** {@code user} may be null; the user-information rule is then skipped. */
    public void validatePasswordPolicy(String password, com.eqms.entity.UserAccount user) {
        JsonNode security = requireConfiguration().getSecurityConfig();
        if (security == null) return;
        int minLength = security.path("passwordMinLength").asInt(12);
        if (password.length() < minLength) {
            throw new IllegalArgumentException("Password must be at least " + minLength + " characters long");
        }
        if (security.path("requireUppercase").asBoolean(true) && !password.matches(".*[A-Z].*")) {
            throw new IllegalArgumentException("Password must contain at least one uppercase letter (A-Z)");
        }
        if (security.path("requireLowercase").asBoolean(true) && !password.matches(".*[a-z].*")) {
            throw new IllegalArgumentException("Password must contain at least one lowercase letter (a-z)");
        }
        if (security.path("requireNumbers").asBoolean(true) && !password.matches(".*[0-9].*")) {
            throw new IllegalArgumentException("Password must contain at least one number (0-9)");
        }
        if (security.path("requireSpecialChars").asBoolean(true) && !password.matches(".*[^a-zA-Z0-9].*")) {
            throw new IllegalArgumentException("Password must contain at least one special character (@, #, $, etc.)");
        }
        if (security.path("disallowWhitespace").asBoolean(false) && password.chars().anyMatch(Character::isWhitespace)) {
            throw new IllegalArgumentException("Password must not contain spaces");
        }
        int minUnique = security.path("minUniqueChars").asInt(0);
        if (minUnique > 0 && password.chars().distinct().count() < minUnique) {
            throw new IllegalArgumentException("Password must contain at least " + minUnique + " different characters");
        }
        int maxRepeated = security.path("maxRepeatedChars").asInt(0);
        if (maxRepeated > 0 && hasRepeatedRun(password, maxRepeated)) {
            throw new IllegalArgumentException("Password must not repeat the same character more than " + maxRepeated + " times in a row");
        }
        if (security.path("disallowSequentialChars").asBoolean(false) && hasSequentialRun(password)) {
            throw new IllegalArgumentException("Password must not contain sequences such as abc, 123 or cba");
        }
        if (security.path("disallowCommonPasswords").asBoolean(false)
                && COMMON_PASSWORDS.contains(password.toLowerCase(java.util.Locale.ROOT))) {
            throw new IllegalArgumentException("Password is too common. Choose a less predictable password");
        }
        if (security.path("disallowUserInfo").asBoolean(false) && user != null && containsUserInfo(password, user)) {
            throw new IllegalArgumentException("Password must not contain your username, e-mail name or name");
        }
    }

    private static boolean hasRepeatedRun(String password, int maxRun) {
        int run = 1;
        for (int i = 1; i < password.length(); i++) {
            run = password.charAt(i) == password.charAt(i - 1) ? run + 1 : 1;
            if (run > maxRun) {
                return true;
            }
        }
        return false;
    }

    /** Three or more consecutive letters/digits, each one code point above (or below) the previous, case-insensitive. */
    private static boolean hasSequentialRun(String password) {
        String p = password.toLowerCase(java.util.Locale.ROOT);
        int up = 1;
        int down = 1;
        for (int i = 1; i < p.length(); i++) {
            char prev = p.charAt(i - 1);
            char cur = p.charAt(i);
            boolean alnum = Character.isLetterOrDigit(cur) && Character.isLetterOrDigit(prev);
            up = alnum && cur == prev + 1 ? up + 1 : 1;
            down = alnum && cur == prev - 1 ? down + 1 : 1;
            if (up >= 3 || down >= 3) {
                return true;
            }
        }
        return false;
    }

    private static boolean containsUserInfo(String password, com.eqms.entity.UserAccount user) {
        String lower = password.toLowerCase(java.util.Locale.ROOT);
        java.util.List<String> tokens = new java.util.ArrayList<>();
        tokens.add(user.getUsername());
        String email = user.getEmail();
        if (email != null && email.contains("@")) {
            tokens.add(email.substring(0, email.indexOf('@')));
        }
        if (user.getFullName() != null) {
            tokens.addAll(java.util.Arrays.asList(user.getFullName().split("\\s+")));
        }
        return tokens.stream()
                .filter(t -> t != null && t.trim().length() >= 3)
                .anyMatch(t -> lower.contains(t.trim().toLowerCase(java.util.Locale.ROOT)));
    }

    public void validatePasswordHistory(String newPassword, String historyStr, int historyCount, PasswordEncoder passwordEncoder) {
        if (historyStr == null || historyStr.isBlank() || historyCount <= 0) {
            return;
        }
        String[] hashes = historyStr.split(",");
        int limit = Math.min(hashes.length, historyCount);
        for (int i = 0; i < limit; i++) {
            if (passwordEncoder.matches(newPassword, hashes[i].trim())) {
                throw new IllegalArgumentException("You cannot reuse any of your last " + historyCount + " passwords");
            }
        }
    }

    public String updatePasswordHistory(String currentHistory, String newHash, int historyCount) {
        if (historyCount <= 0) return "";
        if (currentHistory == null || currentHistory.isBlank()) {
            return newHash;
        }
        String[] hashes = currentHistory.split(",");
        List<String> list = new ArrayList<>();
        list.add(newHash);
        for (String h : hashes) {
            if (!h.isBlank()) {
                list.add(h.trim());
            }
        }
        if (list.size() > historyCount) {
            list = list.subList(0, historyCount);
        }
        return String.join(",", list);
    }

    private JsonNode parse(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to parse default system configuration", ex);
        }
    }
}
