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
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Owner 2026-12-14: the periodic requirement is made from the SOPs whose periodic review was recorded without change (SOP.0003 5.3.2): the preparer chooses the month of the review and ticks the
 * documents; each line keeps the review it came from.
 */
@SpringBootTest
@Transactional
class TrainingRequirementPeriodicReviewsTest {

    @Autowired private TrainingRequirementService requirements;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private TrainingNotifier notifier;

    private UUID department;
    private UserAccount preparer;
    private final LocalDate reviewed = LocalDate.now(TrainingNumberService.ZONE).withDayOfMonth(1);
    private final String month = YearMonth.from(reviewed).toString();

    @BeforeEach
    void setUp() {
        TrainingFlowFixture fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        preparer = fixture.user(department, "training.requirement.prepare", "training.requirement.view");
    }

    /** A document with an effective revision; returns the document. */
    private UUID document(String status, boolean requiresTraining) {
        UUID document = UUID.randomUUID(), type = UUID.randomUUID();
        String tag = document.toString().substring(0, 8);
        jdbc.update("insert into document_types select (jsonb_populate_record(null::document_types, to_jsonb(t) || jsonb_build_object('id', ?::text, 'code', ?::text, 'name', ?::text, 'short_code', ?::text))).* from document_types t limit 1",
                type.toString(), "PT" + tag, "Periodic type " + tag, tag.substring(0, 6));
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at, valid_until, review_date) "
                        + "values (?, ?, ?, '2.0.0', ?, ?, (select id from business_units limit 1), ?, ?, ?, now(), now(), ?, ?)",
                document, "SOP-" + tag, "Cleaning " + tag, status, type, department, preparer.getId(), preparer.getId(),
                java.sql.Date.valueOf(reviewed.plusYears(3)), java.sql.Date.valueOf(reviewed.plusYears(3)));
        jdbc.update("insert into document_revisions(id, document_id, document_number, revision_name, revision_number, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at, document_name, requires_training) "
                        + "select gen_random_uuid(), id, document_number, document_name, '2.0.0', 'EFFECTIVE', document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, now(), now(), document_name, ? from documents where id = ?",
                requiresTraining, document);
        return document;
    }

    private UUID review(UUID document, String outcome) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into document_periodic_reviews(id, document_id, reviewed_on, outcome, recorded_by) values (?,?,?,?,?)", id, document, java.sql.Date.valueOf(reviewed), outcome, preparer.getId());
        return id;
    }

    private Map<String, Object> periodic() {
        return requirements.create(preparer, new TrainingRequirementService.CreateRequest(null, "SOP_PERIODIC", null, reviewed));
    }

    private Map<String, Object> save(Map<String, Object> draft, TrainingRequirementService.LineRequest... lines) {
        return requirements.save(preparer, (UUID) draft.get("id"), new TrainingRequirementService.SaveRequest((Integer) draft.get("version"), null, List.of(lines)));
    }

    private List<Object> waiting() {
        return requirements.reviewedDocuments(preparer, month).stream().map(row -> row.get("documentId")).toList();
    }

    @Test
    void onlyReviewedEffectiveDocumentsThatNeedTrainingWait() {
        UUID wanted = document("ACTIVE", true);
        review(wanted, "NO_CHANGE");
        UUID noTraining = document("ACTIVE", false);
        review(noTraining, "NO_CHANGE");
        UUID changed = document("ACTIVE", true);
        review(changed, "NEEDS_CHANGE");
        UUID obsolete = document("OBSOLETED", true);
        review(obsolete, "NO_CHANGE");

        assertThat(waiting()).contains(wanted).doesNotContain(noTraining, changed, obsolete);
        assertThat(requirements.reviewMonths(preparer)).anySatisfy(row -> {
            assertThat(row.get("month")).isEqualTo(month);
            assertThat(((Number) row.get("count")).intValue()).isGreaterThanOrEqualTo(1);
            assertThat(String.valueOf(row.get("lastReviewedOn"))).isEqualTo(reviewed.toString());
        });
    }

    @Test
    void aLineKeepsTheReviewItCameFromAndTheDocumentNoLongerWaits() {
        UUID first = document("ACTIVE", true), second = document("ACTIVE", true);
        UUID firstReview = review(first, "NO_CHANGE");
        review(second, "NO_CHANGE");
        Map<String, Object> draft = periodic();
        assertThat((List<?>) draft.get("reviewedNotIncluded")).hasSizeGreaterThanOrEqualTo(2);

        Map<String, Object> saved = save(draft, new TrainingRequirementService.LineRequest(reviewed, null, first, firstReview));

        assertThat((List<?>) saved.get("lines")).singleElement().satisfies(line -> assertThat(((Map<?, ?>) line).get("periodicReviewId")).isEqualTo(firstReview));
        assertThat(waiting()).contains(second).doesNotContain(first);
        String code = jdbc.queryForObject("select document_number from documents where id = ?", String.class, second);
        String included = jdbc.queryForObject("select document_number from documents where id = ?", String.class, first);
        assertThat((List<?>) saved.get("reviewedNotIncluded")).asList().anyMatch(item -> String.valueOf(item).contains(code)).noneMatch(item -> String.valueOf(item).contains(included));
    }

    @Test
    void aReviewOfAnotherDocumentIsRefused() {
        UUID first = document("ACTIVE", true), second = document("ACTIVE", true);
        UUID secondReview = review(second, "NO_CHANGE");
        assertThatThrownBy(() -> save(periodic(), new TrainingRequirementService.LineRequest(reviewed, null, first, secondReview))).hasMessageContaining("TRAINING_REQUIREMENT_LINE_INVALID");
    }

    @Test
    void aDocumentWithoutAnEffectiveRevisionCannotBeAddedToAPeriodicRequirement() {
        UUID obsolete = document("OBSOLETED", true);
        assertThatThrownBy(() -> save(periodic(), new TrainingRequirementService.LineRequest(reviewed, null, obsolete))).hasMessageContaining("TRAINING_REQUIREMENT_DOCUMENT_NOT_EFFECTIVE");
    }

    @Test
    void aLineAlreadySavedStaysEvenWhenItsDocumentIsNoLongerEffective() {
        UUID kept = document("ACTIVE", true);
        Map<String, Object> saved = save(periodic(), new TrainingRequirementService.LineRequest(reviewed, null, kept));
        jdbc.update("update documents set status_code = 'OBSOLETED' where id = ?", kept);

        assertThat((List<?>) save(saved, new TrainingRequirementService.LineRequest(reviewed, null, kept)).get("lines")).hasSize(1);
    }
}
