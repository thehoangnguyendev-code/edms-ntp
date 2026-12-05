package com.eqms.service.training;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mockingDetails;

/** DEC-TRAINING-2026-12-05-01 (6A): a version is marked as carrying the factory-wide list only when there is an effective list to carry. */
class TrainingMatrixFactoryCopyTest {

    private final JdbcTemplate jdbc = Mockito.mock(JdbcTemplate.class);
    private final UUID version = UUID.randomUUID();

    private TrainingMatrixService service() {
        TrainingMatrixService service = Mockito.mock(TrainingMatrixService.class, Mockito.CALLS_REAL_METHODS);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "jdbc", jdbc);
        return service;
    }

    private boolean marked() {
        return mockingDetails(jdbc).getInvocations().stream().anyMatch(i -> String.valueOf(i.getArguments()[0]).contains("carries_factory_rows = true"));
    }

    @Test
    void withoutAnEffectiveListTheVersionIsNotMarked() {
        Mockito.when(jdbc.queryForList(contains("m.scope = 'FACTORY'"))).thenReturn(List.of());

        assertThat(service().copyFactoryRows(version)).isZero();
        assertThat(marked()).isFalse();
    }

    @Test
    void withAnEffectiveListTheTopicsAreCopiedAndTheVersionIsMarked() {
        Mockito.when(jdbc.queryForList(contains("m.scope = 'FACTORY'"))).thenReturn(List.of(Map.of("topic_text", "Fire safety", "annual_required", true, "k", "Tfire safety")));

        assertThat(service().copyFactoryRows(version)).isEqualTo(1);
        assertThat(marked()).isTrue();
    }
}
