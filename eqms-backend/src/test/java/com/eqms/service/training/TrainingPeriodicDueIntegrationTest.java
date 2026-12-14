package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;

/**
 * DEC-TRAINING-2026-12-14: "Annual training required = Yes" falls due twelve months after the last training; a SOP also falls due when an approved periodic
 * requirement (SOP.0003 5.3.2) has it and the person was not trained on it since the approval. A training opened from a requirement line knows its SOP,
 * and the head of a department is told that a copy of the requirement was sent.
 */
@SpringBootTest
@Transactional
class TrainingPeriodicDueIntegrationTest {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private TrainingRequirementService requirements;
    @Autowired private TrainingActivityService activities;
    @Autowired private TrainingCopyService copies;

    @MockitoBean private TrainingNotifier notifier;
    @Autowired private jakarta.persistence.EntityManager entities;

    private TrainingFlowFixture fixture;
    private UUID department;
    private UserAccount person, organizer;
    private final LocalDate today = LocalDate.now(TrainingNumberService.ZONE);

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        jdbc.update("update departments set code = 'ZQ' where id = ?", department); // a code a Training Number can be made from
        person = fixture.user(department, "training.requirement.view");
        organizer = fixture.user(department, "training.requirement.prepare", "training.requirement.view", "training.activity.organize", "training.activity.view", "training.code.allocate");
    }

    /** A document with an effective revision that needs training; its number is returned by number(). */
    private UUID document() {
        UUID document = UUID.randomUUID(), type = UUID.randomUUID();
        String tag = document.toString().substring(0, 8);
        jdbc.update("insert into document_types select (jsonb_populate_record(null::document_types, to_jsonb(t) || jsonb_build_object('id', ?::text, 'code', ?::text, 'name', ?::text, 'short_code', ?::text))).* from document_types t limit 1",
                type.toString(), "DT" + tag, "Due type " + tag, tag.substring(0, 6));
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at, periodic_review_cycle) "
                        + "values (?, ?, ?, '2.0.0', 'ACTIVE', ?, (select id from business_units limit 1), ?, ?, ?, now(), now(), 36)",
                document, "SOP-" + tag, "Cleaning " + tag, type, department, organizer.getId(), organizer.getId());
        jdbc.update("insert into document_revisions(id, document_id, document_number, revision_name, revision_number, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at, document_name, requires_training) "
                + "select gen_random_uuid(), id, document_number, document_name, '2.0.0', 'EFFECTIVE', document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, now(), now(), document_name, true from documents where id = ?", document);
        return document;
    }

    private String number(UUID document) {
        return jdbc.queryForObject("select document_number from documents where id = ?", String.class, document);
    }

    private void trained(UserAccount who, UUID document, LocalDate on) {
        UUID activity = UUID.randomUUID();
        String no = "Q-" + activity;
        jdbc.update("insert into training_activities(id,training_number,base_number,organizer_department_id,year,serial,kind,status) values(?,?,?,?,?,?,'UNPLANNED','PLANNED')",
                activity, no, no, department, on.getYear(), (int) (Math.random() * 900000) + 1000);
        jdbc.update("insert into training_records(id, person_user_id, activity_id, training_number, topic_text, document_number, document_revision, completed_on, method, result, full_name, content_sha256) "
                        + "values (gen_random_uuid(), ?, ?, ?, 'Cleaning', ?, '2.0.0', ?, 'CLASSROOM', 'PASSED', ?, ?)",
                who.getId(), activity, no, number(document), java.sql.Date.valueOf(on), who.getFullName(), "0".repeat(64));
    }

    /** A periodic requirement in the given status with one line for the document; approved the given day. */
    private UUID requirement(UUID document, UUID owner, boolean plantWide, String status, LocalDate approvedOn) {
        UUID requirement = UUID.randomUUID(), line = UUID.randomUUID();
        jdbc.update("insert into training_requirements(id, request_no, year, kind, department_id, status, due_by, approved_at, plant_wide) values (?,?,?,'SOP_PERIODIC',?,?,?,?,?)",
                requirement, "REQ-" + requirement.toString().substring(0, 8), today.getYear(), owner, status, java.sql.Date.valueOf(today),
                approvedOn == null ? null : java.sql.Timestamp.valueOf(approvedOn.atTime(12, 0)), plantWide);
        jdbc.update("insert into training_requirement_lines(id, requirement_id, line_no, planned_month, document_id) values (?,?,1,?,?)",
                line, requirement, java.sql.Date.valueOf(today.withDayOfMonth(1)), document);
        return line;
    }

    private String standing(UserAccount who, UUID document, boolean annual) {
        return jdbc.queryForObject("select status from training_requirement_state(?, ?, null, ?)", String.class, who.getId(), number(document), annual);
    }

    @Test
    void yesFallsDueTwelveMonthsAfterTheLastTrainingWhateverTheReviewCycleIs() {
        UUID old = document(), recent = document();
        trained(person, old, today.minusMonths(13));
        trained(person, recent, today.minusMonths(11));

        assertThat(standing(person, old, true)).isEqualTo("DUE");
        assertThat(standing(person, recent, true)).isEqualTo("OK");
        assertThat(jdbc.queryForObject("select period_months from training_requirement_state(?, ?, null, true)", Integer.class, person.getId(), number(old))).isEqualTo(12);
    }

    @Test
    void noDoesNotFallDueByTimeAlone() {
        UUID document = document();
        trained(person, document, today.minusYears(5));

        assertThat(standing(person, document, false)).isEqualTo("OK");
    }

    @Test
    void anApprovedPeriodicRequirementMakesTheSopDueUntilThePersonIsTrainedAgain() {
        UUID document = document();
        trained(person, document, today.minusMonths(6));
        requirement(document, department, true, "EFFECTIVE", today.minusDays(2));

        assertThat(standing(person, document, false)).isEqualTo("DUE");
        assertThat(standing(person, document, true)).isEqualTo("DUE");

        trained(person, document, today);
        assertThat(standing(person, document, false)).isEqualTo("OK");
    }

    @Test
    void aRequirementThatIsNotApprovedOrIsOfAnotherDepartmentChangesNothing() {
        UUID waiting = document(), elsewhere = document();
        trained(person, waiting, today.minusMonths(6));
        trained(person, elsewhere, today.minusMonths(6));
        requirement(waiting, department, true, "PENDING_APPROVAL", null);
        requirement(elsewhere, fixture.department(), false, "EFFECTIVE", today.minusDays(2));

        assertThat(standing(person, waiting, false)).isEqualTo("OK");
        assertThat(standing(person, elsewhere, false)).isEqualTo("OK");
    }

    @Test
    void aPersonNeverTrainedStaysMissing() {
        UUID document = document();
        requirement(document, department, true, "EFFECTIVE", today.minusDays(2));

        assertThat(standing(person, document, false)).isEqualTo("MISSING");
    }

    @Test
    @SuppressWarnings("unchecked")
    void aTrainingOpenedFromALineKnowsItsSop() {
        UUID document = document();
        UUID line = requirement(document, department, false, "EFFECTIVE", today);

        Map<String, Object> after = requirements.openActivity(organizer, line);
        UUID activity = jdbc.queryForObject("select activity_id from training_requirement_lines where id = ?", UUID.class, line);
        Map<String, Object> topic = (Map<String, Object>) activities.get(organizer, activity).get("requirementTopic");

        assertThat(after).isNotNull();
        assertThat(topic).containsEntry("topicText", number(document) + " " + jdbc.queryForObject("select document_name from documents where id = ?", String.class, document));
        assertThat(topic.get("documentRevisionId")).isEqualTo(jdbc.queryForObject("select id from document_revisions where document_id = ? and status_code = 'EFFECTIVE'", UUID.class, document));
        assertThat(String.valueOf(topic.get("requestNo"))).startsWith("REQ-");
    }

    @Test
    void theHeadOfADepartmentIsToldOnceThatACopyWasSent() {
        UUID other = fixture.department();
        UserAccount head = fixture.user(other, "training.requirement.view");
        jdbc.update("update departments set department_head_id = ? where id = ?", head.getId(), other);
        UUID headless = fixture.department();
        requirement(document(), department, false, "EFFECTIVE", today);
        UUID requirement = jdbc.queryForObject("select id from training_requirements order by created_at desc limit 1", UUID.class);

        // a department without a head stops the whole sending: nothing is written and nobody is told
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> copies.send(organizer, "TRAINING_REQUIREMENT", requirement, new TrainingCopyService.SendRequest(List.of(other, headless), null)))
                .hasMessageContaining("TRAINING_COPY_NO_HEAD");
        assertThat(jdbc.queryForObject("select count(*) from training_copy_distributions where object_id = ?", Integer.class, requirement)).isZero();
        copies.send(organizer, "TRAINING_REQUIREMENT", requirement, new TrainingCopyService.SendRequest(List.of(other), null));
        copies.send(organizer, "TRAINING_REQUIREMENT", requirement, new TrainingCopyService.SendRequest(List.of(other), null));

        verify(notifier, times(1)).sendKeyed(eq("TRAINING_REQUIREMENT_COPY_SENT"), argThat((UserAccount to) -> head.getId().equals(to.getId())), any(), anyString(), anyString(),
                eq("TRAINING_COPY"), eq(requirement), anyString(), isNull(), isNull(), any());
        verifyNoMoreInteractions(notifier);
    }

    // SOP.0003 5.3.2: the copy goes to the departments concerned "to serve as the basis for training implementation", so a department that was sent one reads it.

    @Test
    void theAuditTrailNamesTheDepartmentAndItsHeadWhenACopyIsSentAndReceived() {
        UUID other = fixture.department();
        UserAccount head = headOf(other);
        UUID requirement = sentRequirement(other);
        copies.receive(head, (UUID) rows(copies.list(head, "TRAINING_REQUIREMENT", requirement), "rows").get(0).get("id"));
        entities.flush();

        String name = jdbc.queryForObject("select name from departments where id = ?", String.class, other);
        assertThat(recorded(requirement, "TRAINING_COPY_SENT")).containsExactly("Departments Sent To = " + name + " (" + head.getFullName() + ")");
        assertThat(recorded(requirement, "TRAINING_COPY_RECEIVED")).containsExactly("Department = " + name);
    }

    private List<String> recorded(UUID requirement, String action) {
        return jdbc.queryForList("""
            select c.field_name || ' = ' || c.new_value from audit_log_changes c join audit_logs a on a.id = c.audit_log_id
             where a.entity_id = ? and a.action = ?
            """, String.class, requirement, action);
    }

    private UUID sentRequirement(UUID recipient) {
        UUID line = requirement(document(), department, false, "EFFECTIVE", today);
        UUID requirement = jdbc.queryForObject("select requirement_id from training_requirement_lines where id = ?", UUID.class, line);
        // a copy can only go to a department that has a Department Head
        if (jdbc.queryForObject("select department_head_id is null from departments where id = ?", Boolean.class, recipient)) headOf(recipient);
        copies.send(organizer, "TRAINING_REQUIREMENT", requirement, new TrainingCopyService.SendRequest(List.of(recipient), null));
        return requirement;
    }

    private Map<String, Object> recipient(Map<String, Object> log, UUID of) {
        return rows(log, "recipients").stream().filter(r -> of.equals(r.get("departmentId"))).findFirst().orElseThrow();
    }

    private UserAccount headOf(UUID of) {
        UserAccount head = fixture.user(of);
        jdbc.update("update departments set department_head_id = ? where id = ?", head.getId(), of);
        return head;
    }

    @Test
    void theHeadOfADepartmentThatWasSentACopyReadsItAndConfirmsItWithoutAFurtherPermission() {
        UUID other = fixture.department();
        UserAccount head = headOf(other);
        UUID requirement = sentRequirement(other);

        assertThat(requirements.open(head, requirement)).containsEntry("copyReader", true).containsKey("lines");
        List<Map<String, Object>> mine = rows(copies.mine(head, null, null, 1, 10));
        assertThat(mine).hasSize(1);
        assertThat(mine.get(0)).containsEntry("canReceive", true);
        assertThat(rows(copies.list(head, "TRAINING_REQUIREMENT", requirement), "rows")).hasSize(1);
        copies.receive(head, (UUID) mine.get(0).get("id"));
        assertThat(rows(copies.mine(head, null, null, 1, 10)).get(0).get("receivedAt")).isNotNull();
        // the copy is for reading: what guards the Audit Trail and the changes of the requirement stays closed
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> requirements.get(head, requirement)).isInstanceOf(SecurityException.class);
    }

    @Test
    void aPersonOfTheReceivingDepartmentWhoMayReadRequirementsReadsTheCopy() {
        UUID other = fixture.department();
        UserAccount reader = fixture.user(other, "training.requirement.view");
        UUID requirement = sentRequirement(other);

        assertThat(requirements.open(reader, requirement)).containsEntry("copyReader", true);
    }

    @Test
    void nobodyElseReadsARequirementBecauseACopyOfItWasSent() {
        UUID other = fixture.department(), third = fixture.department();
        UserAccount withoutPermission = fixture.user(other);
        UserAccount headNotSent = headOf(third);
        UserAccount readerNotSent = fixture.user(third, "training.requirement.view");
        UUID requirement = sentRequirement(other);

        for (UserAccount stranger : List.of(withoutPermission, headNotSent, readerNotSent)) {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> requirements.open(stranger, requirement)).isInstanceOf(SecurityException.class);
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> copies.list(stranger, "TRAINING_REQUIREMENT", requirement)).isInstanceOf(SecurityException.class);
        }
        assertThat(rows(copies.mine(headNotSent, null, null, 1, 10))).isEmpty();
    }

    @Test
    void theCopiesReceivedListIsFilteredByTheServer() {
        UUID other = fixture.department();
        UserAccount head = headOf(other);
        UUID first = sentRequirement(other);
        UUID second = sentRequirement(other);
        copies.receive(head, (UUID) rows(copies.list(head, "TRAINING_REQUIREMENT", first), "rows").get(0).get("id"));
        String reference = jdbc.queryForObject("select request_no from training_requirements where id = ?", String.class, second);
        String day = today.toString(), tomorrow = today.plusDays(1).toString();

        assertThat(found(head, Map.of())).hasSize(2);
        assertThat(found(head, Map.of("state", "PENDING"))).extracting(r -> r.get("objectName")).containsExactly(reference);
        assertThat(found(head, Map.of("state", "RECEIVED"))).hasSize(1);
        assertThat(found(head, Map.of("search", reference.toLowerCase()))).hasSize(1);
        assertThat(found(head, Map.of("objectType", "TRAINING_JOB_ASSIGNMENT"))).isEmpty();
        assertThat(found(head, Map.of("fromDepartment", "no such department"))).isEmpty();
        assertThat(found(head, Map.of("sentFrom", day, "sentTo", day))).hasSize(2);
        assertThat(found(head, Map.of("sentFrom", tomorrow))).isEmpty();
        assertThat(found(head, Map.of("receivedFrom", day))).hasSize(1);
        for (String key : List.of("sentBy", "receivedBy", "received", "state")) {
            assertThat(rows(copies.mine(head, key, "asc", 1, 10, Map.of()))).hasSize(2);
        }
    }

    private List<Map<String, Object>> found(UserAccount who, Map<String, String> filters) {
        return rows(copies.mine(who, null, null, 1, 10, filters));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aCopyNotYetReceivedCanBeRemindedOnceTheDepartmentHasAHead() {
        UUID other = fixture.department();
        UUID requirement = sentRequirement(other);

        // the head is taken away after the copy was sent
        jdbc.update("update departments set department_head_id = null where id = ?", other);
        Map<String, Object> log = copies.list(organizer, "TRAINING_REQUIREMENT", requirement);
        assertThat(recipient(log, other)).containsEntry("sendable", false).containsEntry("headName", null);
        assertThat(rows(log, "rows").get(0)).containsEntry("headMissing", true).containsEntry("canRemind", false);
        UUID copy = (UUID) rows(log, "rows").get(0).get("id");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> copies.remind(organizer, copy)).hasMessageContaining("TRAINING_COPY_NO_HEAD");

        UserAccount head = headOf(other);
        log = copies.list(organizer, "TRAINING_REQUIREMENT", requirement);
        assertThat(recipient(log, other)).containsEntry("sendable", true).containsEntry("headName", head.getFullName())
                .containsEntry("headUsername", head.getUsername()).containsEntry("headEmail", head.getEmail());
        // only who may send is given the heads and their addresses
        assertThat(rows(copies.list(head, "TRAINING_REQUIREMENT", requirement), "recipients")).isEmpty();
        assertThat(rows(log, "rows").get(0)).containsEntry("headMissing", false).containsEntry("canRemind", true);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> copies.remind(person, copy)).isInstanceOf(SecurityException.class);
        copies.remind(organizer, copy);
        copies.remind(organizer, copy);

        verify(notifier, times(2)).sendKeyed(eq("TRAINING_REQUIREMENT_COPY_SENT"), argThat((UserAccount to) -> head.getId().equals(to.getId())), any(), anyString(), anyString(),
                eq("TRAINING_COPY"), eq(requirement), isNull(), isNull(), isNull(), any());
        entities.flush();
        assertThat(jdbc.queryForObject("select count(*) from audit_logs where action = 'TRAINING_COPY_REMINDED' and entity_id = ?", Integer.class, requirement)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from training_copy_distributions where object_id = ?", Integer.class, requirement)).isEqualTo(1);

        copies.receive(head, copy);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> copies.remind(organizer, copy)).hasMessageContaining("TRAINING_COPY_ALREADY_RECEIVED");
    }

    private static List<Map<String, Object>> rows(Map<String, Object> page) {
        return rows(page, "data");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> page, String key) {
        return (List<Map<String, Object>>) page.get(key);
    }
}
