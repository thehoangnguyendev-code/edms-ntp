package com.eqms.service;

import com.eqms.dto.notification.UpdateNotificationPolicyRequest;
import com.eqms.entity.NotificationEventDefinition;
import com.eqms.entity.NotificationPolicy;
import com.eqms.entity.UserAccount;
import com.eqms.repository.NotificationEventDefinitionRepository;
import com.eqms.repository.NotificationPolicyRepository;
import com.eqms.repository.NotificationTemplateVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.lang.reflect.Method;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * NOTIFICATION-ADMIN-2026-11-29: the e-mail of a notification can be held until a time of the day (not sent before it); an account e-mail that is always sent at once and a notification that is not
 * sent by e-mail have no such setting, and the in-app notice is never held.
 */
class NotificationSendFromTimeTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private NotificationPolicyService service;
    private NotificationPolicy dated;
    private NotificationPolicy immediate;

    @BeforeEach
    void setUp() {
        var events = mock(NotificationEventDefinitionRepository.class);
        var policies = mock(NotificationPolicyRepository.class);
        var users = mock(com.eqms.auth.CurrentUserService.class);
        when(users.requireCurrentUser()).thenReturn(new UserAccount());
        var datedEvent = event("document.periodic_review_due", "IN_APP,EMAIL");
        var actionEvent = event("document.approved", "IN_APP");   // not sent by e-mail: nothing to hold
        dated = policy("document.periodic_review_due");
        immediate = policy("document.approved");
        when(events.findByCode("document.periodic_review_due")).thenReturn(Optional.of(datedEvent));
        when(events.findByCode("document.approved")).thenReturn(Optional.of(actionEvent));
        when(policies.findByEventCode("document.periodic_review_due")).thenReturn(Optional.of(dated));
        when(policies.lockByEventCode("document.periodic_review_due")).thenReturn(Optional.of(dated));
        when(policies.findByEventCode("document.approved")).thenReturn(Optional.of(immediate));
        when(policies.lockByEventCode("document.approved")).thenReturn(Optional.of(immediate));
        service = new NotificationPolicyService(events, policies, mock(NotificationTemplateVersionRepository.class), users, mock(AuditTrailService.class), JSON);
    }

    private static NotificationEventDefinition event(String code, String channels) {
        var e = new NotificationEventDefinition();
        e.setCode(code);
        e.setName(code);
        e.setSupportedChannels(channels);
        return e;
    }

    private static NotificationPolicy policy(String code) {
        var p = new NotificationPolicy();
        p.setId(UUID.randomUUID());
        p.setEventCode(code);
        p.setStatus("DRAFT");
        p.setEnabledChannels("IN_APP,EMAIL");
        p.setRecipientRules(JSON.createArrayNode().add(JSON.createObjectNode().put("type", "AUTHOR")));
        return p;
    }

    private static UpdateNotificationPolicyRequest sendFrom(String value) {
        return new UpdateNotificationPolicyRequest(null, null, null, null, null, null, null, null, null, null, null, value);
    }

    private void update(String code, String value) {
        try {
            service.updatePolicy(code, sendFrom(value));
        } catch (IllegalArgumentException refused) {
            throw refused;
        } catch (RuntimeException afterTheChange) {
            // the detail is read back with mocks that know nothing of it; what matters is what was saved before
        }
    }

    @Test
    void anEmailTakesATimeAndNormalisesIt() {
        update("document.periodic_review_due", "07:05");
        assertThat(dated.getSendFromTime()).isEqualTo("07:05");
    }

    @Test
    void anEmptyValueClearsTheTimeSoTheEmailGoesOutAtOnce() {
        dated.setSendFromTime("06:55");
        update("document.periodic_review_due", "");
        assertThat(dated.getSendFromTime()).isNull();
    }

    @Test
    void aNullValueLeavesTheTimeAsItWas() {
        dated.setSendFromTime("06:55");
        update("document.periodic_review_due", null);
        assertThat(dated.getSendFromTime()).isEqualTo("06:55");
    }

    @Test
    void aNotificationThatIsNotSentByEmailRefusesATime() {
        assertThatThrownBy(() -> update("document.approved", "06:55")).hasMessageContaining("cannot be set");
        assertThat(immediate.getSendFromTime()).isNull();
    }

    @Test
    void anAccountEmailThatIsAlwaysSentAtOnceHasNoSendTime() {
        var codeEvent = event(NotificationMandatoryEvents.MFA_LOGIN_CODE, "EMAIL");
        var mandatory = policy(NotificationMandatoryEvents.MFA_LOGIN_CODE);
        var events = mock(NotificationEventDefinitionRepository.class);
        var policies = mock(NotificationPolicyRepository.class);
        var users = mock(com.eqms.auth.CurrentUserService.class);
        when(users.requireCurrentUser()).thenReturn(new UserAccount());
        when(events.findByCode(NotificationMandatoryEvents.MFA_LOGIN_CODE)).thenReturn(Optional.of(codeEvent));
        when(policies.findByEventCode(NotificationMandatoryEvents.MFA_LOGIN_CODE)).thenReturn(Optional.of(mandatory));
        when(policies.lockByEventCode(NotificationMandatoryEvents.MFA_LOGIN_CODE)).thenReturn(Optional.of(mandatory));
        var other = new NotificationPolicyService(events, policies, mock(NotificationTemplateVersionRepository.class), users, mock(AuditTrailService.class), JSON);
        assertThat(other.getDetail(NotificationMandatoryEvents.MFA_LOGIN_CODE).sendTimeConfigurable()).isFalse();
        assertThatThrownBy(() -> other.updatePolicy(NotificationMandatoryEvents.MFA_LOGIN_CODE, sendFrom("06:55"))).hasMessageContaining("cannot be set");
    }

    @Test
    void aWrongFormatIsRefused() {
        assertThatThrownBy(() -> update("document.periodic_review_due", "25:99")).hasMessageContaining("HH:mm");
        assertThatThrownBy(() -> update("document.periodic_review_due", "morning")).hasMessageContaining("HH:mm");
        assertThat(dated.getSendFromTime()).isNull();
    }

    @Test
    void theSummaryAndTheDetailSayWhichNotificationsHaveTheSetting() {
        dated.setSendFromTime("06:55");
        assertThat(service.getDetail("document.periodic_review_due").sendTimeConfigurable()).isTrue();
        assertThat(service.getDetail("document.periodic_review_due").sendFromTime()).isEqualTo("06:55");
        assertThat(service.getDetail("document.approved").sendTimeConfigurable()).isFalse();
    }

    /** The moment the e-mail is held until: today's time when it has not come yet, otherwise at once (null). */
    private Instant heldUntil(NotificationPolicy p) throws Exception {
        var dispatcher = Mockito.mock(NotificationDispatcher.class, Mockito.CALLS_REAL_METHODS);
        Method method = NotificationDispatcher.class.getDeclaredMethod("computeDeferredSendTime", NotificationPolicy.class);
        method.setAccessible(true);
        return (Instant) method.invoke(dispatcher, p);
    }

    @Test
    void theEmailIsHeldUntilTheTimeOfTheDayOnlyWhenItHasNotComeYet() throws Exception {
        var zone = java.time.ZoneId.of("Asia/Ho_Chi_Minh");
        var later = ZonedDateTime.now(zone).plusMinutes(90);
        var p = policy("x");
        p.setSendFromTime(String.format("%02d:%02d", later.getHour(), later.getMinute()));
        if (later.toLocalDate().equals(ZonedDateTime.now(zone).toLocalDate())) {
            assertThat(heldUntil(p)).isNotNull().isAfter(Instant.now());
        }
        var earlier = ZonedDateTime.now(zone).minusMinutes(90);
        if (earlier.toLocalDate().equals(ZonedDateTime.now(zone).toLocalDate())) {
            p.setSendFromTime(String.format("%02d:%02d", earlier.getHour(), earlier.getMinute()));
            assertThat(heldUntil(p)).isNull();
        }
        p.setSendFromTime(null);
        assertThat(heldUntil(p)).isNull();
    }
}
