package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.DocumentAuthorizationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/** The search for people to choose: only a person who works with documents or organizes training may use it, and it never writes. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingPeopleChoiceServiceTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingAccess access;
    @Mock DocumentAuthorizationService documents;

    private final UserAccount actor = mock(UserAccount.class);
    private TrainingPeopleChoiceService service;

    @BeforeEach
    void setUp() {
        service = new TrainingPeopleChoiceService(jdbc, access, documents);
        when(documents.canManageDocumentWorkspace(actor)).thenReturn(false);
        when(documents.canCreateDocument(actor)).thenReturn(false);
        when(access.has(actor, "training.activity.organize")).thenReturn(false);
    }

    @Test
    void thePeopleSearchIsRefusedToSomeoneWhoCannotEditDocumentsNorOrganizeTraining() {
        assertThatThrownBy(() -> service.people(actor, "an", 20)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.queryPeople(actor, "an", null, null, 1, 20)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.groups(actor, "DEPARTMENT")).isInstanceOf(SecurityException.class);
        verify(jdbc, never()).queryForList(anyString(), any(Object[].class));
    }

    @Test
    void aPersonWhoOrganizesTrainingMaySearchButAGroupMustBeKnown() {
        when(access.has(actor, "training.activity.organize")).thenReturn(true);

        assertThatThrownBy(() -> service.groups(actor, "NOT_A_GROUP")).isInstanceOf(IllegalArgumentException.class).hasMessage("TRAINING_GROUP_INVALID");
    }
}
