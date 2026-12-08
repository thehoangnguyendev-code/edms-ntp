package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Date;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** DEC-TRAINING-2026-12-06-01: who is told about the training room, and when. */
class TrainingVenueNoticesTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final TrainingStore store = mock(TrainingStore.class);
    private final TrainingNotifier notifier = mock(TrainingNotifier.class);
    private final UserAccountRepository users = mock(UserAccountRepository.class);
    private final TrainingVenueNotices notices = new TrainingVenueNotices(jdbc, store, notifier, users);
    private final UUID activity = UUID.randomUUID(), contactId = UUID.randomUUID();
    private final UserAccount contact = mock(UserAccount.class), actor = mock(UserAccount.class);
    private final Map<String, Object> session = new HashMap<>();
    private final LocalDate day = LocalDate.of(2026, 12, 20);

    @BeforeEach
    void setUp() {
        when(contact.getId()).thenReturn(contactId);
        when(contact.getStatus()).thenReturn(UserStatus.Active);
        when(contact.getFullName()).thenReturn("Room Keeper");
        when(actor.getId()).thenReturn(UUID.randomUUID());
        when(users.findById(contactId)).thenReturn(Optional.of(contact));
        when(jdbc.queryForList("select user_id from training_venue_contacts", UUID.class)).thenReturn(List.of(contactId));
        activityStatus("NOTIFIED");
        when(store.activity(activity)).thenReturn(Optional.of(Map.of()));
        session.putAll(Map.of("id", UUID.randomUUID(), "session_no", 1, "status", "PLANNED", "method", "CLASSROOM", "location_type", "ONSITE",
                "venue", "Meeting room 2", "scheduled_on", Date.valueOf(day), "people", 5));
        when(jdbc.queryForList(contains("from training_sessions s"), eq(activity))).thenReturn(List.of(session));
    }

    private void activityStatus(String status) {
        when(jdbc.queryForMap(anyString(), eq(activity))).thenReturn(Map.of("status", status, "training_number", "TRN/QA/26-001"));
    }

    private void toldBefore() {
        session.put("told", session.get("id"));
        session.put("told_on", Date.valueOf(day));
        session.put("told_venue", "Meeting room 2");
    }

    private void sent(String event) {
        verify(notifier).sendWith(eq(event), eq(contact), eq(actor), anyString(), anyString(), eq("TRAINING_ACTIVITY"), eq(activity), any());
        verifyNoMoreInteractions(notifier);
    }

    @Test
    void theRoomIsAskedForWhenTheTrainingIsNotified() {
        notices.sync(actor, activity, true);
        sent("TRAINING_VENUE_REQUESTED");
    }

    @Test
    void beforeTheNoticeNothingIsAsked() {
        notices.sync(actor, activity, false);
        verifyNoInteractions(notifier);
    }

    @Test
    void anOnlineSessionOrASelfReadingNeedsNoRoom() {
        session.put("location_type", "ONLINE");
        notices.sync(actor, activity, true);
        session.put("location_type", "ONSITE");
        session.put("method", "SELF_READING");
        notices.sync(actor, activity, true);
        verifyNoInteractions(notifier);
    }

    @Test
    void theSameDayAndPlaceAreNotToldTwice() {
        toldBefore();
        notices.sync(actor, activity, true);
        verifyNoInteractions(notifier);
    }

    @Test
    void aNewDayIsTold() {
        toldBefore();
        session.put("scheduled_on", Date.valueOf(day.plusDays(3)));
        notices.sync(actor, activity, false);
        sent("TRAINING_VENUE_CHANGED");
    }

    @Test
    void aCancelledSessionReleasesTheRoom() {
        toldBefore();
        session.put("status", "CANCELLED");
        notices.sync(actor, activity, false);
        sent("TRAINING_VENUE_RELEASED");
    }

    @Test
    void aCancelledTrainingReleasesTheRoom() {
        toldBefore();
        activityStatus("CANCELLED");
        notices.sync(actor, activity, false);
        sent("TRAINING_VENUE_RELEASED");
    }

    @Test
    void nobodyChosenSendsNothing() {
        when(jdbc.queryForList("select user_id from training_venue_contacts", UUID.class)).thenReturn(List.of());
        notices.sync(actor, activity, true);
        verifyNoInteractions(notifier);
    }
}
