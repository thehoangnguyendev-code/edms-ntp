package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** TRAINING-SOP-ALIGNMENT-2026-12-15: three points of SOP.0003 (5.3.1, 5.3.2, 5.3.6). */
@SpringBootTest
@Transactional
class TrainingSopAlignmentIntegrationTest {

    @Autowired private TrainingDocumentIntegrationService integration;
    @Autowired private TrainingJobRoleService jobRoles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private TrainingImpactService impacts;
    @MockitoBean private TrainingNotifier notifier;

    private TrainingFlowFixture fixture;
    private UUID drafting, related;
    private UserAccount draftingHead, relatedHead, admin;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        drafting = fixture.department();
        related = fixture.department();
        draftingHead = head(drafting);
        relatedHead = head(related);
        admin = fixture.user(drafting, "training.admin.manage");
    }

    private UserAccount head(UUID department) {
        UserAccount person = fixture.user(department);
        jdbc.update("update departments set department_head_id = ? where id = ?", person.getId(), department);
        return person;
    }

    // ------------------------------------------------------------------ 5.3.6: who trains

    /** An activity of a document with both departments needing training; the related department sent its head on its list. */
    private Map<String, Object> activity(String reason) {
        UUID document = UUID.randomUUID(), type = UUID.randomUUID(), unit = UUID.randomUUID(), id = UUID.randomUUID();
        String tag = id.toString().substring(0, 8);
        jdbc.update("insert into business_units(id, code, name, is_active, created_at, updated_at) values (?,?,?,true,now(),now())", unit, "B" + tag, "Unit " + tag);
        jdbc.update("insert into document_types select (jsonb_populate_record(null::document_types, to_jsonb(t) || jsonb_build_object('id', ?::text, 'code', ?::text, 'name', ?::text, 'short_code', ?::text))).* from document_types t limit 1",
                type.toString(), "Y" + tag, "Type " + tag, "Y" + tag);
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at) "
                + "values (?,?,?,'1.0','ACTIVE',?,?,?,?,?,now(),now())", document, "SOP-" + tag, "Test SOP", type, unit, drafting, admin.getId(), admin.getId());
        jdbc.update("insert into training_activities(id,training_number,base_number,organizer_department_id,year,serial,kind,kind_reason,status,document_id,document_number,document_name) values(?,?,?,?,?,?,'UNPLANNED',?,'PLANNED',?,?,?)",
                id, "TRN/T/26-" + tag, "TRN/T/26-" + tag, drafting, 2026, 1, reason, document, "SOP-" + tag, "Test SOP");
        UUID line = UUID.randomUUID();
        jdbc.update("insert into document_distribution(id, document_id, department_id) values (?,?,?)", line, document, related);
        jdbc.update("insert into training_list_submissions(distribution_id, people, people_hash, submitted_by) values (?, ?::jsonb, 'x', ?)",
                line, "[{\"personId\":\"" + relatedHead.getId() + "\"}]", relatedHead.getId());
        when(impacts.linesNeedingTraining(id)).thenReturn(List.of(
                Map.of("department_id", drafting, "department_name", "Drafting", "head_id", draftingHead.getId()),
                Map.of("department_id", related, "department_name", "Related", "head_id", relatedHead.getId(), "distribution_id", line)));
        return jdbc.queryForMap("select * from training_activities where id = ?", id);
    }

    private List<UUID> trainers(Map<String, Object> activity) {
        ReflectionTestUtils.invokeMethod(integration, "prepareDepartmentSessions", activity, admin);
        return jdbc.queryForList("select trainer_user_id from training_sessions where activity_id = ? order by session_no", UUID.class, activity.get("id"));
    }

    private List<UUID> trainees(Map<String, Object> activity) {
        return jdbc.queryForList("select person_user_id from training_participants where activity_id = ?", UUID.class, activity.get("id"));
    }

    @Test
    void aFirstVersionIsTrainedByTheDraftingDepartmentAlsoForTheRelatedDepartment() {
        Map<String, Object> activity = activity("NEW_SOP");

        assertThat(trainers(activity)).containsExactly(draftingHead.getId(), draftingHead.getId());
        // the head of the related department is not the trainer any more, so stays a trainee of the list the department sent
        assertThat(trainees(activity)).containsExactly(relatedHead.getId());
    }

    @Test
    void anUpgradeIsTrainedByTheHeadOfEachDepartment() {
        Map<String, Object> activity = activity("SOP_VERSION");

        assertThat(trainers(activity)).containsExactly(draftingHead.getId(), relatedHead.getId());
        assertThat(trainees(activity)).isEmpty();
    }

    // ------------------------------------------------------------------ 5.3.1: the job description changes

    private UUID position() {
        UUID id = fixture.position(related, false);
        jdbc.update("update training_job_roles set description = 'Old duties' where id = ?", id);
        return id;
    }

    private void save(UserAccount actor, UUID id, String name, String description) {
        int version = jdbc.queryForObject("select version from training_job_roles where id = ?", Integer.class, id);
        jobRoles.save(actor, id, new TrainingJobRoleService.SaveRequest(null, name, null, null, description, null, true, version));
    }

    @Test
    void aChangedJobDescriptionIsToldToTheHeadOfTheDepartment() {
        UUID id = position();

        save(admin, id, "Operator", "New duties");

        verify(notifier).sendKeyed(eq("TRAINING_JOB_DESCRIPTION_CHANGED"), org.mockito.ArgumentMatchers.argThat(u -> u.getId().equals(relatedHead.getId())), eq(admin),
                eq("Training: job description changed"), anyString(), eq("TRAINING_MATRIX_LIST"), eq(id), anyString(), isNull(), isNull(), any());
    }

    @Test
    void nothingIsToldWhenTheDescriptionStaysOrTheHeadMadeTheChange() {
        UUID id = position();
        save(admin, id, "Another name", "Old duties");
        UserAccount headWithScreen = fixture.user(related, "training.admin.manage");
        jdbc.update("update departments set department_head_id = ? where id = ?", headWithScreen.getId(), related);

        save(headWithScreen, id, "Another name", "New duties");

        verifyNoInteractions(notifier);
    }

    // ------------------------------------------------------------------ 5.3.2: contents of the annual requirement

    @Test
    void theAnnualRequirementAsksForTheTrendsInErrors() {
        assertThat(jdbc.queryForList("select name from training_annual_mandatory_topics where active", String.class))
                .contains("General GMP", "Data integrity", "Aseptic technique", "Error trends");
    }
}
