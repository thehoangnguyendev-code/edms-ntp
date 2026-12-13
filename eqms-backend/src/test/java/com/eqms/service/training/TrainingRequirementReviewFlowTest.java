package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.ElectronicSignatureService;
import com.eqms.service.SignatureTokenConsumptionService;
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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/** Owner 2026-12-13: a training requirement is Draft, Pending Review, Pending Approval, Effective; only the persons named in the record act on it. */
@SpringBootTest
@Transactional
class TrainingRequirementReviewFlowTest {

    @Autowired private TrainingRequirementService requirements;
    @Autowired private TrainingCopyService copies;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private UUID department;
    private UserAccount preparer, reviewer, approver, otherReviewer, otherApprover, everything;
    private final int year = LocalDate.now().getYear() + 1;

    @BeforeEach
    void setUp() {
        TrainingFlowFixture fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        preparer = fixture.user(department, "training.requirement.prepare", "training.requirement.view", "training.approval.designate");
        reviewer = fixture.user(department, "training.requirement.review", "training.requirement.view");
        approver = fixture.user(department, "training.requirement.approve", "training.requirement.view");
        otherReviewer = fixture.user(department, "training.requirement.review", "training.requirement.view");
        otherApprover = fixture.user(department, "training.requirement.approve", "training.requirement.view");
        everything = fixture.user(department, "training.requirement.prepare", "training.requirement.review", "training.requirement.approve", "training.requirement.view", "training.approval.designate");
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private Map<String, Object> draft(UserAccount maker, UserAccount reviews, UserAccount approves) {
        Map<String, Object> draft = requirements.create(maker, new TrainingRequirementService.CreateRequest(year, "ANNUAL", null, null));
        return requirements.save(maker, (UUID) draft.get("id"), save(draft, reviews, approves));
    }

    private TrainingRequirementService.SaveRequest save(Map<String, Object> current, UserAccount reviews, UserAccount approves) {
        return new TrainingRequirementService.SaveRequest(version(current), null, List.of(new TrainingRequirementService.LineRequest(LocalDate.of(year, 3, 1), "Hygiene", null)),
                reviews == null ? null : reviews.getId(), approves == null ? null : approves.getId());
    }

    private static Integer version(Map<String, Object> r) { return (Integer) r.get("version"); }
    private static UUID id(Map<String, Object> r) { return (UUID) r.get("id"); }
    private static TrainingRequirementService.SignRequest sign(Map<String, Object> r) { return new TrainingRequirementService.SignRequest(version(r), "token"); }
    private static TrainingRequirementService.RejectRequest no(Map<String, Object> r) { return new TrainingRequirementService.RejectRequest(version(r), "wrong month", "token"); }
    private Map<String, Object> submit(Map<String, Object> r) { return requirements.submit(preparer, id(r), new TrainingRequirementService.SubmitRequest(version(r), "token")); }

    @SuppressWarnings("unchecked")
    private Map<String, Object> caps(UserAccount who, Map<String, Object> r) { return (Map<String, Object>) requirements.get(who, id(r)).get("capabilities"); }

    private int pending(Map<String, Object> r, String step) {
        return jdbc.queryForObject("select count(*) from training_approval_assignments where object_id=? and step_code=? and status='PENDING'", Integer.class, id(r), step);
    }

    @SuppressWarnings("unchecked")
    private List<Object> choices(UserAccount who, Map<String, Object> r, String step, UserAccount exclude) {
        Map<String, Object> page = requirements.eligibleApprovers(who, id(r), step, exclude == null ? null : exclude.getId(), "", 1, 100);
        return ((List<Map<String, Object>>) page.get("data")).stream().map(row -> row.get("id")).toList();
    }

    @Test
    void draftThenReviewThenApprovalThenEffective() {
        Map<String, Object> draft = draft(preparer, reviewer, approver);

        Map<String, Object> sent = submit(draft);
        assertThat(sent.get("status")).isEqualTo("PENDING_REVIEW");
        assertThat(pending(sent, "REQUIREMENT_REVIEW")).isEqualTo(1);
        assertThat(pending(sent, "REQUIREMENT_APPROVE")).as("the approver is asked only after the review").isZero();
        assertThat(caps(reviewer, sent)).containsEntry("review", true).containsEntry("reject", true).containsEntry("approve", false);
        assertThat(caps(approver, sent)).containsEntry("review", false).containsEntry("approve", false).containsEntry("reject", false);
        assertThat(caps(otherReviewer, sent)).containsEntry("review", false).containsEntry("reject", false);
        assertThat(caps(preparer, sent)).containsEntry("edit", false).containsEntry("submit", false).containsEntry("review", false);

        Map<String, Object> reviewed = requirements.review(reviewer, id(sent), sign(sent));
        assertThat(reviewed.get("status")).isEqualTo("PENDING_APPROVAL");
        assertThat(reviewed.get("reviewedByName")).isEqualTo(reviewer.getFullName());
        assertThat(pending(reviewed, "REQUIREMENT_APPROVE")).isEqualTo(1);
        assertThat(caps(approver, reviewed)).containsEntry("approve", true).containsEntry("reject", true);
        assertThat(caps(reviewer, reviewed)).containsEntry("review", false).containsEntry("approve", false).containsEntry("reject", false);
        assertThat(caps(otherApprover, reviewed)).containsEntry("approve", false);

        Map<String, Object> done = requirements.approve(approver, id(reviewed), sign(reviewed));
        assertThat(done.get("status")).isEqualTo("EFFECTIVE");
        assertThat(done.get("approvedByName")).isEqualTo(approver.getFullName());
        assertThat(copies.list(preparer, "TRAINING_REQUIREMENT", id(done)).get("canSend")).as("an effective requirement is sent to the departments").isEqualTo(true);
    }

    @Test
    void onlyThePersonsNamedInTheRecordActOnIt() {
        Map<String, Object> sent = submit(draft(preparer, reviewer, approver));

        assertThatThrownBy(() -> requirements.review(otherReviewer, id(sent), sign(sent))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.review(approver, id(sent), sign(sent))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.approve(approver, id(sent), sign(sent))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.reject(otherReviewer, id(sent), no(sent))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.review(preparer, id(sent), sign(sent))).isInstanceOf(RuntimeException.class);

        Map<String, Object> reviewed = requirements.review(reviewer, id(sent), sign(sent));
        assertThatThrownBy(() -> requirements.approve(otherApprover, id(reviewed), sign(reviewed))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.approve(reviewer, id(reviewed), sign(reviewed))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> requirements.reject(reviewer, id(reviewed), no(reviewed))).isInstanceOf(RuntimeException.class);
    }

    @Test
    void aRejectionAtEitherStepIsSignedAndGoesBackToDraft() {
        Map<String, Object> sent = submit(draft(preparer, reviewer, approver));
        assertThatThrownBy(() -> requirements.reject(reviewer, id(sent), new TrainingRequirementService.RejectRequest(version(sent), "why", null)))
                .hasMessageContaining("TRAINING_SIGNATURE_REQUIRED");
        assertThatThrownBy(() -> requirements.reject(reviewer, id(sent), new TrainingRequirementService.RejectRequest(version(sent), " ", "token")))
                .hasMessageContaining("TRAINING_REASON_REQUIRED");

        Map<String, Object> back = requirements.reject(reviewer, id(sent), no(sent));
        assertThat(back.get("status")).isEqualTo("DRAFT");
        assertThat(back.get("rejectedByName")).isEqualTo(reviewer.getFullName());
        assertThat(back.get("rejectReason")).isEqualTo("wrong month");
        assertThat(pending(back, "REQUIREMENT_REVIEW")).isZero();

        Map<String, Object> again = submit(back);
        assertThat(again.get("rejectedByName")).isNull();
        Map<String, Object> reviewed = requirements.review(reviewer, id(again), sign(again));
        Map<String, Object> refused = requirements.reject(approver, id(reviewed), no(reviewed));
        assertThat(refused.get("status")).isEqualTo("DRAFT");
        assertThat(refused.get("reviewedByName")).as("the review is done again for the changed draft").isNull();
        assertThat(refused.get("rejectedByName")).isEqualTo(approver.getFullName());
        assertThat(pending(refused, "REQUIREMENT_APPROVE")).isZero();
        assertThat(submit(refused).get("status")).isEqualTo("PENDING_REVIEW");
    }

    @Test
    void aPersonTakesOneRoleOnly() {
        Map<String, Object> draft = draft(everything, null, null);

        assertThat(choices(everything, draft, "REQUIREMENT_REVIEW", null)).doesNotContain(everything.getId()).contains(reviewer.getId(), otherReviewer.getId()).doesNotContain(approver.getId(), preparer.getId());
        assertThat(choices(everything, draft, "REQUIREMENT_APPROVE", reviewer)).doesNotContain(everything.getId(), reviewer.getId()).contains(approver.getId());

        assertThatThrownBy(() -> requirements.save(everything, id(draft), save(draft, everything, approver))).hasMessageContaining(TrainingApprovalService.SEGREGATION);
        assertThatThrownBy(() -> requirements.save(everything, id(draft), save(draft, reviewer, everything))).hasMessageContaining(TrainingApprovalService.SEGREGATION);
        assertThatThrownBy(() -> requirements.save(everything, id(draft), save(draft, otherApprover, otherApprover))).hasMessageContaining(TrainingApprovalService.SEGREGATION);
        assertThatThrownBy(() -> requirements.save(everything, id(draft), save(draft, approver, otherApprover))).hasMessageContaining(TrainingApprovalService.NOT_ELIGIBLE);
    }

    @Test
    void aDraftIsNotSentWithoutBothNames() {
        Map<String, Object> none = draft(preparer, null, null);
        assertThatThrownBy(() -> submit(none)).hasMessageContaining("TRAINING_REQUIREMENT_REVIEWER_REQUIRED");
        Map<String, Object> half = requirements.save(preparer, id(none), save(none, reviewer, null));
        assertThatThrownBy(() -> submit(half)).hasMessageContaining("TRAINING_REQUIREMENT_APPROVER_REQUIRED");
    }

    @Test
    void theListOffersEachPersonOnlyTheirStep() {
        Map<String, Object> sent = submit(draft(preparer, reviewer, approver));
        assertThat(listActions(reviewer, sent)).containsEntry("review", true).containsEntry("approve", false);
        assertThat(listActions(approver, sent)).containsEntry("review", false).containsEntry("approve", false);
        assertThat(listActions(otherReviewer, sent)).containsEntry("review", false);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> listActions(UserAccount who, Map<String, Object> r) {
        Map<String, Object> page = requirements.list(who, year, null, null, null, null, 1, 100);
        return ((List<Map<String, Object>>) page.get("data")).stream().filter(row -> id(r).equals(row.get("id"))).map(row -> (Map<String, Object>) row.get("actions")).findFirst().orElseThrow();
    }
}
