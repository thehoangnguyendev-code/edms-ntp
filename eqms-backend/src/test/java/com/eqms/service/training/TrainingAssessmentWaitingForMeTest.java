package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The Waiting-for-me list of the assessment library is the number on the menu: what the person may approve and did not make, change or send. Real database. */
@SpringBootTest
@Transactional
class TrainingAssessmentWaitingForMeTest {
    @Autowired JdbcTemplate jdbc;

    private final TrainingAccess access = mock(TrainingAccess.class);
    private TrainingAssessmentLibraryService library;
    private UserAccount me;
    private UUID other;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        List<UUID> users = jdbc.queryForList("select id from app_users order by id limit 2", UUID.class);
        assumeTrue(users.size() == 2, "needs two users");
        me = new UserAccount();
        me.setId(users.get(0));
        other = users.get(1);
        TrainingShadow shadow = mock(TrainingShadow.class);
        when(shadow.around(any(), any(), any(), any(), anyBoolean(), any())).thenAnswer(i -> ((Supplier<Object>) i.getArgument(5)).get());
        library = new TrainingAssessmentLibraryService(jdbc, access, mock(TrainingStore.class), mock(ElectronicSignatureService.class), mock(AuditTrailService.class), new ObjectMapper(),
                mock(TrainingFileService.class), mock(com.eqms.service.OnlyOfficeDocumentEditService.class), mock(TrainingPreviewMarking.class), shadow);
    }

    private void pending(String code, UUID createdBy, UUID updatedBy, UUID submittedBy) {
        jdbc.update("insert into training_assessment_defs(id, code, version_no, revision_number, name, kind, status, created_by, updated_by, submitted_by) values (?,?,1,'0.0.1','T','CHECKLIST','PENDING_APPROVAL',?,?,?)",
                UUID.randomUUID(), code, createdBy, updatedBy, submittedBy);
    }

    private long waiting() {
        Map<String, Object> page = library.page(me, null, null, null, null, "desc", 1, 10, Map.of("waitingForMe", "true"));
        return ((Number) ((Map<?, ?>) page.get("pagination")).get("total")).longValue();
    }

    @Test
    void anApproverSeesOnlyWhatSomeoneElseSent() {
        when(access.has(any(), any(String[].class))).thenReturn(true);
        long before = waiting();
        pending("TAW-A-" + UUID.randomUUID().toString().substring(0, 6), other, other, other);
        pending("TAW-B-" + UUID.randomUUID().toString().substring(0, 6), me.getId(), me.getId(), me.getId());
        pending("TAW-C-" + UUID.randomUUID().toString().substring(0, 6), other, other, me.getId());
        assertThat(waiting()).isEqualTo(before + 1);
    }

    @Test
    void aTestSentBackWaitsForTheOneWhoSentItUntilTheySendItAgain() {
        when(access.has(any(), any(String[].class))).thenReturn(false);
        long before = waiting();
        String code = "TAW-E-" + UUID.randomUUID().toString().substring(0, 6);
        pending(code, me.getId(), me.getId(), me.getId());
        UUID id = jdbc.queryForObject("select id from training_assessment_defs where code = ?", UUID.class, code);
        UserAccount approver = new UserAccount();
        approver.setId(other);
        library.returnToDraft(approver, id, new TrainingAssessmentLibraryService.ReasonRequest("wrong question"));
        assertThat(waiting()).isEqualTo(before + 1);
    }

    @Test
    void aPersonWhoMayNotApproveHasNothingWaiting() {
        when(access.has(any(), any(String[].class))).thenReturn(false);
        pending("TAW-D-" + UUID.randomUUID().toString().substring(0, 6), other, other, other);
        assertThat(waiting()).isZero();
    }
}
