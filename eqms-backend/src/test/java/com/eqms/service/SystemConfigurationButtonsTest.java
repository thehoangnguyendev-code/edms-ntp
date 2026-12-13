package com.eqms.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.dto.user.SystemConfigurationRequest;
import com.eqms.entity.SystemConfiguration;
import com.eqms.entity.UserAccount;
import com.eqms.repository.SystemConfigurationRepository;
import com.eqms.util.ConfigurationAuditPage;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class SystemConfigurationButtonsTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private SystemConfigurationRepository repository;
    private AuditTrailService audit;
    private NotificationRealtimeService realtime;
    private SystemConfigurationService service;
    private SystemConfiguration config;

    @BeforeEach void setUp() throws Exception {
        TransactionSynchronizationManager.initSynchronization();
        repository = mock(SystemConfigurationRepository.class);
        audit = mock(AuditTrailService.class);
        realtime = mock(NotificationRealtimeService.class);
        var user = mock(CurrentUserService.class);
        when(user.requireCurrentUser()).thenReturn(new UserAccount());
        config = new SystemConfiguration();
        var general = mapper.createObjectNode();
        general.put("systemDisplayName", "EQMS");
        general.put("dateTimeFormat", com.eqms.util.DateTimeFormatUtils.DISPLAY_FORMAT_CODE);
        general.put("timeZone", com.eqms.util.DateTimeFormatUtils.ZONE_ID);
        general.putObject("appearance").putObject("buttonAppearance").put("radius", "standard");
        config.setGeneralConfig(general);
        config.setSecurityConfig(mapper.readTree("{\"sessionTimeoutMinutes\":30}"));
        config.setDocumentsConfig(mapper.readTree("{\"maxUploadSizeMb\":25}"));
        config.setNotificationsConfig(mapper.createObjectNode());
        config.setIntegrationsConfig(mapper.createObjectNode());
        config.setFeaturesConfig(mapper.createArrayNode());
        when(repository.findByConfigKey("default")).thenReturn(Optional.of(config));
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new SystemConfigurationService(repository, null, mapper, audit, user, null, null, null,
                "http://localhost:9000", "bucket", "key", "secret", "documents", "controlled-copies", "templates", "training", "audit", "temp", 5);
        var office = mock(OnlyOfficeConfigurationService.class);
        when(office.mergeGeneralConfigForStorage(any(), any())).thenAnswer(inv -> inv.getArgument(0));
        when(office.sanitizeGeneralConfigForResponse(any())).thenAnswer(inv -> inv.getArgument(0));
        ReflectionTestUtils.setField(service, "onlyOfficeConfigurationService", office);
        ReflectionTestUtils.setField(service, "notificationRealtimeService", realtime);
    }

    @AfterEach void clear() { TransactionSynchronizationManager.clearSynchronization(); }

    private SystemConfigurationRequest request(String value) throws Exception {
        var general = config.getGeneralConfig().deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode) general.get("appearance")).set("buttonAppearance", mapper.readTree(value));
        return new SystemConfigurationRequest(general, null, null, null, null, null);
    }

    @Test void rejectsInvalidDataBeforeSaveAndRequiresGeneralManage() throws Exception {
        var invalid = request("{\"radius\":\"url(evil)\"}");
        assertThrows(IllegalArgumentException.class, () -> service.updateConfiguration(invalid, page -> true));
        verify(repository, never()).save(any());
        var valid = request("{\"radius\":\"pill\"}");
        assertThrows(AccessDeniedException.class, () -> service.updateConfiguration(valid, page -> page == ConfigurationAuditPage.SECURITY));
        verifyNoInteractions(audit, realtime);
        assertTrue(TransactionSynchronizationManager.getSynchronizations().isEmpty());
    }

    @Test @SuppressWarnings({"unchecked", "rawtypes"})
    void savesAndAuditsBeforeAfterAndPublishesOnlyAfterCommit() throws Exception {
        service.updateConfiguration(request("{\"radius\":\"pill\",\"variants\":{\"default\":\"outline\"},\"sizes\":{\"default\":\"sm\"}}"), page -> page == ConfigurationAuditPage.GENERAL);
        var changes = (ArgumentCaptor<List<AuditTrailChangeResponse>>) (ArgumentCaptor) ArgumentCaptor.forClass(List.class);
        verify(audit).logAs(any(), eq(ConfigurationAuditPage.GENERAL.entityType()), anyString(), any(), anyString(), any(), any(), anyString(), changes.capture());
        assertTrue(changes.getValue().stream().anyMatch(c -> "standard".equals(c.oldValue()) && "pill".equals(c.newValue())));
        assertEquals("pill", service.getPublicBranding().buttonAppearance().path("radius").asText());
        verifyNoInteractions(realtime);
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        verify(realtime).publishGlobalEvent("branding-updated");
    }

    @Test void rollbackOrAuditFailureDoesNotBroadcastAndResetReturnsBuiltInPresentation() throws Exception {
        service.updateConfiguration(request("null"), page -> true);
        assertNull(service.getPublicBranding().buttonAppearance());
        TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
        verifyNoInteractions(realtime);
        TransactionSynchronizationManager.clearSynchronization();
        TransactionSynchronizationManager.initSynchronization();
        doThrow(new IllegalStateException("audit unavailable")).when(audit).logAs(any(), anyString(), anyString(), any(), anyString(), any(), any(), anyString(), any());
        var next = request("{\"radius\":\"small\"}");
        assertThrows(IllegalStateException.class, () -> service.updateConfiguration(next, page -> true));
        assertTrue(TransactionSynchronizationManager.getSynchronizations().isEmpty());
        verifyNoInteractions(realtime);
    }
}
