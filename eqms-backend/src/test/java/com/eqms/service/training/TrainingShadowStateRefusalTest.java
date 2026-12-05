package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.authorization.AuthorizationDecision;
import com.eqms.service.authorization.AuthorizationEngineService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Owner 2026-12-04, option 2A: a refusal of the engine because of the state of the activity is a 409 Conflict; a refusal about who may act stays 403. */
class TrainingShadowStateRefusalTest {
    private final AuthorizationEngineService engine = mock(AuthorizationEngineService.class);
    private final TrainingShadow shadow = new TrainingShadow(engine);
    private final UserAccount actor = mock(UserAccount.class);

    @Test
    void aRefusalBecauseOfTheStateIsAConflict() {
        when(engine.authorize(any())).thenReturn(AuthorizationDecision.deny("TRAINING_ACTIVITY_INVALID_STATE", null, "NOTIFIED"));
        assertThatThrownBy(() -> shadow.around(actor, "TRAINING_ACTIVITY", UUID.randomUUID(), "EDIT", true, () -> "done"))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode().value()).isEqualTo(HttpStatus.CONFLICT.value());
                    assertThat(e.getMessage()).contains("TRAINING_ACTIVITY_INVALID_STATE");
                });
    }

    @Test
    void aRefusalAboutWhoMayActStaysForbidden() {
        when(engine.authorize(any())).thenReturn(AuthorizationDecision.deny("PERMISSION_MISSING", "training.activity.organize", "PLANNED"));
        assertThatThrownBy(() -> shadow.around(actor, "TRAINING_ACTIVITY", UUID.randomUUID(), "EDIT", true, () -> "done")).isInstanceOf(AccessDeniedException.class);
    }
}
