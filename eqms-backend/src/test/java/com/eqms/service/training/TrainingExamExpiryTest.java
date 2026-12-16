package com.eqms.service.training;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Method;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** D2 (2026-12-16), TC-TR-0810: when a trainee opens a test whose time ran out, the server marks the attempt EXPIRED and says so. The 409 must not roll that mark back, otherwise the attempt stays open
 *  for ever and TRAINING_EXAM_ATTEMPT_USED can never be reached. */
class TrainingExamExpiryTest {
    @Test
    void startKeepsTheExpiredMarkWhenItRefusesWithAConflict() throws Exception {
        Method start = TrainingExamService.class.getMethod("start", com.eqms.entity.UserAccount.class, UUID.class);
        Transactional tx = start.getAnnotation(Transactional.class);
        assertThat(tx).isNotNull();
        assertThat(List.of(tx.noRollbackFor())).contains(ResponseStatusException.class);
    }
}
