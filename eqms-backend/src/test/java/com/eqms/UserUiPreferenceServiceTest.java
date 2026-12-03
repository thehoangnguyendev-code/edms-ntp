package com.eqms;

import com.eqms.auth.CurrentUserService;
import com.eqms.controller.UserUiPreferenceController;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserUiPreference;
import com.eqms.repository.UserUiPreferenceRepository;
import com.eqms.service.UserUiPreferenceService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserUiPreferenceServiceTest {

    private static final UUID ADA = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final String KEY = UserUiPreferenceService.NOTIFICATION_DOCK;

    @Mock UserUiPreferenceRepository repository;
    @Mock CurrentUserService currentUserService;
    @Mock UserAccount currentUser;

    private final ObjectMapper mapper = new ObjectMapper();

    private UserUiPreferenceService service() {
        return new UserUiPreferenceService(repository, mapper);
    }

    @Test
    void aNewPreferenceIsStoredForThatUserAndKeyOnly() throws Exception {
        when(repository.findByUserIdAndPrefKey(ADA, KEY)).thenReturn(Optional.empty());

        var saved = service().save(ADA, KEY, mapper.readTree("{\"pinned\":true}"));

        ArgumentCaptor<UserUiPreference> row = ArgumentCaptor.forClass(UserUiPreference.class);
        verify(repository).save(row.capture());
        assertThat(row.getValue().getUserId()).isEqualTo(ADA);
        assertThat(row.getValue().getPrefKey()).isEqualTo(KEY);
        assertThat(mapper.readTree(row.getValue().getValue()).get("pinned").asBoolean()).isTrue();
        assertThat(row.getValue().getUpdatedAt()).isNotNull();
        assertThat(saved.get("pinned").asBoolean()).isTrue();
    }

    @Test
    void savingAgainChangesTheExistingRowInsteadOfAddingOne() throws Exception {
        UserUiPreference existing = new UserUiPreference();
        existing.setId(UUID.randomUUID());
        existing.setUserId(ADA);
        existing.setPrefKey(KEY);
        existing.setValue("{\"pinned\":true}");
        when(repository.findByUserIdAndPrefKey(ADA, KEY)).thenReturn(Optional.of(existing));

        service().save(ADA, KEY, mapper.readTree("{\"pinned\":false}"));

        verify(repository).save(existing);
        assertThat(mapper.readTree(existing.getValue()).get("pinned").asBoolean()).isFalse();
    }

    @Test
    void whatIsReadIsWhatWasStored_andNothingStoredIsEmpty() throws Exception {
        UserUiPreference row = new UserUiPreference();
        row.setValue("{\"pinned\":true}");
        when(repository.findByUserIdAndPrefKey(ADA, KEY)).thenReturn(Optional.of(row));
        assertThat(service().find(ADA, KEY)).hasValueSatisfying(value -> assertThat(value.get("pinned").asBoolean()).isTrue());

        UUID other = UUID.randomUUID();
        when(repository.findByUserIdAndPrefKey(other, KEY)).thenReturn(Optional.empty());
        assertThat(service().find(other, KEY)).isEmpty();
    }

    @Test
    void aCorruptStoredRowReadsAsAnEmptyObjectInsteadOfBreakingTheScreen() {
        UserUiPreference row = new UserUiPreference();
        row.setValue("{not json");
        when(repository.findByUserIdAndPrefKey(ADA, KEY)).thenReturn(Optional.of(row));

        assertThat(service().find(ADA, KEY)).hasValueSatisfying(value -> assertThat(value.isObject() && value.isEmpty()).isTrue());
    }

    @Test
    void onlyKnownKeysExist() throws Exception {
        for (String key : new String[] {"theme", "notification-dock/x", "", "NOTIFICATION-DOCK"}) {
            assertThatThrownBy(() -> service().save(ADA, key, mapper.readTree("{\"pinned\":true}")), key).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> service().find(ADA, key), key).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> service().reset(ADA, key), key).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> service().find(ADA, null)).isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void theValueMustBeExactlyAPinnedFlag() throws Exception {
        for (String json : new String[] {"true", "[]", "\"pinned\"", "{}", "{\"pinned\":\"yes\"}", "{\"pinned\":1}", "{\"pinned\":null}",
                "{\"pinned\":true,\"width\":500}", "{\"width\":500}"}) {
            assertThatThrownBy(() -> service().save(ADA, KEY, mapper.readTree(json)), json).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> service().save(ADA, KEY, null)).isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void sidebarFavouritesKeepTheListInOrderForThatUser() throws Exception {
        String key = UserUiPreferenceService.SIDEBAR_FAVORITES;
        when(repository.findByUserIdAndPrefKey(ADA, key)).thenReturn(Optional.empty());

        var saved = service().save(ADA, key, mapper.readTree("{\"ids\":[\"b\",\"a\"]}"));

        ArgumentCaptor<UserUiPreference> row = ArgumentCaptor.forClass(UserUiPreference.class);
        verify(repository).save(row.capture());
        assertThat(row.getValue().getUserId()).isEqualTo(ADA);
        assertThat(row.getValue().getPrefKey()).isEqualTo(key);
        assertThat(mapper.readTree(row.getValue().getValue()).get("ids")).extracting(n -> n.asText()).containsExactly("b", "a");
        assertThat(saved.get("ids")).hasSize(2);
        service().save(ADA, key, mapper.readTree("{\"ids\":[]}")); // clearing every favourite is allowed
    }

    @Test
    void sidebarFavouritesRefuseAnyOtherShape() throws Exception {
        String key = UserUiPreferenceService.SIDEBAR_FAVORITES;
        String tooMany = "{\"ids\":[" + java.util.stream.IntStream.range(0, 201).mapToObj(i -> "\"m" + i + "\"").collect(java.util.stream.Collectors.joining(",")) + "]}";
        String tooLong = "{\"ids\":[\"" + "x".repeat(101) + "\"]}";
        for (String json : new String[] {"[]", "{}", "{\"ids\":\"a\"}", "{\"ids\":[1]}", "{\"ids\":[null]}", "{\"ids\":[\"\"]}", "{\"ids\":[\" \"]}",
                "{\"ids\":[\"a\",\"a\"]}", "{\"ids\":[],\"x\":1}", tooMany, tooLong}) {
            assertThatThrownBy(() -> service().save(ADA, key, mapper.readTree(json)), json).isInstanceOf(IllegalArgumentException.class);
        }
        verify(repository, never()).save(any());
    }

    @Test
    void resettingDeletesOnlyThatUsersRow() {
        UserUiPreference row = new UserUiPreference();
        when(repository.findByUserIdAndPrefKey(ADA, KEY)).thenReturn(Optional.of(row));

        service().reset(ADA, KEY);

        verify(repository).delete(row);
    }

    @Test
    void dashboardLayoutAcceptsKnownDistinctWidgetsAndRejectsInvalidSettings() throws Exception {
        String key = UserUiPreferenceService.DASHBOARD_LAYOUT;
        when(repository.findByUserIdAndPrefKey(ADA, key)).thenReturn(Optional.empty());
        var result = service().save(ADA, key, mapper.readTree("{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"half\"}]}"));
        assertThat(result.path("widgets").size()).isEqualTo(1);
        // the six widths and a height in rows (2..16) are accepted
        var sized = service().save(ADA, key, mapper.readTree("{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"quarter\",\"height\":2},"
                + "{\"id\":\"pending-work\",\"visible\":true,\"width\":\"two-thirds\",\"height\":16},{\"id\":\"audit-activity\",\"visible\":true,\"width\":\"three-quarters\"}]}"));
        assertThat(sized.path("widgets").get(0).path("height").asInt()).isEqualTo(2);
        for (String invalid : new String[]{"{}", "{\"widgets\":[{\"id\":\"not-real\",\"visible\":true,\"width\":\"full\"}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"bad\"}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"third\",\"height\":1}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"third\",\"height\":17}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"third\",\"height\":\"5\"}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"third\",\"height\":4.5}]}", "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"width\":\"half\"},{\"id\":\"my-documents\",\"visible\":false,\"width\":\"full\"}]}"}) {
            assertThatThrownBy(() -> service().save(ADA, key, mapper.readTree(invalid))).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void dashboardLayoutAcceptsGridPlacesAndRefusesPlacesOutsideTheGrid() throws Exception {
        String key = UserUiPreferenceService.DASHBOARD_LAYOUT;
        when(repository.findByUserIdAndPrefKey(ADA, key)).thenReturn(Optional.empty());
        // grid places (x, y, w, optional h), mixed with a card saved in the older shape (kept as it was)
        var result = service().save(ADA, key, mapper.readTree("{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":3,\"h\":12},"
                + "{\"id\":\"pending-work\",\"visible\":true,\"x\":3,\"y\":0,\"w\":9},{\"id\":\"audit-activity\",\"visible\":false,\"width\":\"half\"}]}"));
        assertThat(result.path("widgets").size()).isEqualTo(3);
        for (String invalid : new String[]{
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":6,\"y\":0,\"w\":7}]}",          // wider than the grid
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":0}]}",          // no width
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":-1,\"y\":0,\"w\":3}]}",         // before the first column
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":3,\"h\":3}]}",   // lower than 4 rows
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":3,\"h\":201}]}", // taller than 200 rows
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"w\":3}]}",                 // no row
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":3,\"width\":\"half\"}]}", // two shapes at once
                "{\"widgets\":[{\"id\":\"my-documents\",\"visible\":true,\"x\":0,\"y\":0,\"w\":\"3\"}]}"}) {     // width as text
            assertThatThrownBy(() -> service().save(ADA, key, mapper.readTree(invalid))).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void independentDashboardWidgetsCanBeSavedAlongsideLegacyPreferences() throws Exception {
        String key = UserUiPreferenceService.DASHBOARD_LAYOUT;
        when(repository.findByUserIdAndPrefKey(ADA, key)).thenReturn(Optional.empty());
        var widgets = mapper.createArrayNode();
        for (String id : new String[]{"admin-total-users", "admin-total-documents", "admin-revisions-in-flight", "admin-audit-events",
                "user-pending-actions", "user-pending-review", "user-pending-approval", "user-effective-documents", "user-pending-training",
                "system-uptime", "database-connections", "active-sessions", "failed-logins", "users-by-status", "compliance-queues",
                "system-runtime", "locked-accounts", "electronic-signatures", "admin-kpis", "user-kpis", "system-monitoring",
                "backup-last-success", "backup-completed", "backup-failed", "backup-unverified", "backup-daily", "backup-attention",
                "backup-ledger", "backup-store-check", "backup-manual-copy",
                "notifications-unread", "notifications-recent", "training-my-tasks", "training-my-signatures", "reports-recent-runs",
                "reports-failed-runs", "audit-recent-events", "open-access-reviews", "open-audit-trail-reviews",
                "open-controlled-copy-discrepancies",
                "notifications-personal", "notifications-by-type", "notifications-delivery-failures", "training-my-task-list", "training-my-approval-list", "training-my-records", "training-activities-in-progress", "training-activities-overdue", "training-activities-awaiting-qa"}) {
            widgets.addObject().put("id", id).put("visible", false).put("width", "full");
        }
        var layout = mapper.createObjectNode().set("widgets", widgets);
        assertThat(service().save(ADA, key, layout)).isEqualTo(layout);
        verify(repository).findByUserIdAndPrefKey(ADA, key);
        verify(repository).save(org.mockito.ArgumentMatchers.argThat(row -> row.getUserId().equals(ADA)));
    }

    @Test
    void theControllerAlwaysActsOnTheSignedInUserAndTakesNoUserIdFromTheRequest() throws Exception {
        UUID signedIn = UUID.randomUUID();
        when(currentUserService.requireCurrentUser()).thenReturn(currentUser);
        when(currentUser.getId()).thenReturn(signedIn);
        when(repository.findByUserIdAndPrefKey(signedIn, KEY)).thenReturn(Optional.empty());
        UserUiPreferenceController controller = new UserUiPreferenceController(currentUserService, service(), mapper);

        var body = controller.get(KEY).getBody();
        controller.save(KEY, mapper.readTree("{\"pinned\":true}"));
        controller.reset(KEY);

        assertThat(body.isObject() && body.isEmpty()).isTrue(); // never customised: an empty object
        verify(repository, org.mockito.Mockito.times(3)).findByUserIdAndPrefKey(signedIn, KEY);
        verify(repository, never()).findByUserIdAndPrefKey(ADA, KEY);
    }
}
