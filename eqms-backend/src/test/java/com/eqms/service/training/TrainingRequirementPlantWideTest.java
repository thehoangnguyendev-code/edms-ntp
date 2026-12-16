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
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;

/** Owner 2026-12-14: Quality Assurance prepares the training requirement of the whole plant, for the annual and the SOP periodic kind (SOP.0003 5.3.2). */
@SpringBootTest
@Transactional
class TrainingRequirementPlantWideTest {

    @Autowired private TrainingRequirementService requirements;
    @Autowired private TrainingReminderScheduler reminders;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private TrainingNotifier notifier;

    private UUID quality, production;
    private UserAccount preparer, otherPreparer, productionViewer;
    private final int year = LocalDate.now().getYear() + 1;

    @BeforeEach
    void setUp() {
        TrainingFlowFixture fixture = new TrainingFlowFixture(jdbc, users);
        quality = fixture.department();
        production = fixture.department();
        preparer = fixture.user(quality, "training.requirement.prepare", "training.requirement.view");
        otherPreparer = fixture.user(production, "training.requirement.prepare", "training.requirement.view");
        productionViewer = fixture.user(production, "training.requirement.view");
    }

    private Map<String, Object> annual(UserAccount who) {
        return requirements.create(who, new TrainingRequirementService.CreateRequest(year, "ANNUAL", null, null));
    }

    private static UUID id(Map<String, Object> r) { return (UUID) r.get("id"); }

    @Test
    void anAnnualRequirementIsForTheWholePlantAndDueTheYearBefore() {
        Map<String, Object> draft = annual(preparer);

        assertThat(draft.get("plantWide")).isEqualTo(true);
        assertThat(draft.get("departmentId")).isEqualTo(quality);
        assertThat(String.valueOf(draft.get("dueBy"))).isEqualTo(LocalDate.of(year - 1, 12, 31).toString());
        assertThatThrownBy(() -> annual(preparer)).hasMessageContaining("TRAINING_REQUIREMENT_PLANT_EXISTS");
    }

    @Test
    void aPeriodicRequirementTakesItsYearFromTheReviewAndMayPlanIntoTheNextYear() {
        LocalDate reviewed = LocalDate.of(year - 1, 12, 5);
        Map<String, Object> draft = requirements.create(preparer, new TrainingRequirementService.CreateRequest(null, "SOP_PERIODIC", null, reviewed));

        assertThat(draft.get("plantWide")).isEqualTo(true);
        assertThat(draft.get("year")).isEqualTo(year - 1);
        assertThat(String.valueOf(draft.get("dueBy"))).isEqualTo(LocalDate.of(year - 1, 12, 31).toString());
        Map<String, Object> saved = requirements.save(preparer, id(draft), new TrainingRequirementService.SaveRequest((Integer) draft.get("version"), null,
                List.of(new TrainingRequirementService.LineRequest(LocalDate.of(year, 1, 1), "Cleaning SOP", null))));
        assertThat((List<?>) saved.get("lines")).hasSize(1);
    }

    @Test
    void thePermissionToPrepareIsNotLimitedToTheDepartmentAndOthersSeeItOnlyOnceEffective() {
        Map<String, Object> draft = annual(preparer);

        assertThat(requirements.get(otherPreparer, id(draft)).get("requestNo")).isEqualTo(draft.get("requestNo"));
        assertThatThrownBy(() -> requirements.get(productionViewer, id(draft))).isInstanceOf(SecurityException.class);

        jdbc.update("update training_requirements set status='EFFECTIVE' where id=?", id(draft));
        assertThat(requirements.get(productionViewer, id(draft)).get("status")).isEqualTo("EFFECTIVE");
        assertThat(rows(productionViewer)).contains(id(draft));
    }

    @SuppressWarnings("unchecked")
    private List<Object> rows(UserAccount who) {
        Map<String, Object> page = requirements.list(who, year, null, null, null, null, 1, 100);
        return ((List<Map<String, Object>>) page.get("data")).stream().map(row -> row.get("id")).toList();
    }

    @Test
    void theAnnualReminderGoesToWhoMayPrepareUntilThePlantRequirementIsEffective() {
        LocalDate inWindow = LocalDate.of(year - 1, 12, 14);
        reminders.sendAll(inWindow);
        verify(notifier, atLeastOnce()).sendKeyed(eq("TRAINING_REQUIREMENT_DUE"), argThat(u -> u != null && u.getId().equals(preparer.getId())), isNull(), any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());

        Map<String, Object> draft = annual(preparer);
        jdbc.update("update training_requirements set status='EFFECTIVE' where id=?", id(draft));
        reset(notifier);
        reminders.sendAll(inWindow);
        // the running year of this empty database has no requirement and stays asked; the year that is now effective is not
        verify(notifier, never()).sendKeyed(eq("TRAINING_REQUIREMENT_DUE"), any(), any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.startsWith("req-year:" + year + ":"), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }
}
