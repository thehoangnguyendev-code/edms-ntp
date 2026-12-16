package com.eqms;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.dto.document.RevisionListItemResponse;
import com.eqms.service.RevisionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** "Pending My Review / Approval" hold a revision only while it is the person's turn to sign it. Real database. */
@SpringBootTest
@Transactional
class RevisionPendingTurnIntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired RevisionService revisionService;

    private UUID first;
    private UUID second;

    @BeforeEach
    void people() {
        List<UUID> users = jdbc.queryForList("select id from app_users order by id limit 2", UUID.class);
        assertThat(users).hasSize(2);
        first = users.get(0);
        second = users.get(1);
    }

    /** A document with one revision in the given status. */
    private UUID revision(String status, String reviewFlowMode) {
        UUID type = jdbc.queryForObject("select id from document_types limit 1", UUID.class);
        UUID unit = jdbc.queryForObject("select id from business_units limit 1", UUID.class);
        UUID department = jdbc.queryForObject("select id from departments limit 1", UUID.class);
        UUID document = UUID.randomUUID();
        UUID revision = UUID.randomUUID();
        String number = "PT-" + document.toString().substring(0, 8);
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at) "
                + "values (?,?,'turn test','1.0','ACTIVE',?,?,?,?,?,now(),now())", document, number, type, unit, department, first, first);
        jdbc.update("insert into document_revisions(id, document_id, document_number, document_name, revision_number, revision_name, status_code, review_flow_mode, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at) "
                + "values (?,?,?,'turn test','1.0','turn test',?,?,?,?,?,?,?,now(),now())", revision, document, number, status, reviewFlowMode, type, unit, department, first, first);
        return revision;
    }

    private void participant(UUID revision, UUID user, String type, int order) {
        jdbc.update("insert into revision_workflow_participants(id, revision_id, user_id, participant_type, sequence_order, action_status) values (?,?,?,?,?,'PENDING')",
                UUID.randomUUID(), revision, user, type, order);
    }

    private void sign(UUID revision, UUID user, String action) {
        jdbc.update("update revision_workflow_participants set action_status=? where revision_id=? and user_id=?", action, revision, user);
    }

    /** Whether the list holds the revision, and the menu count of that kind. */
    private record Seen(boolean listed, long count) {}

    private Seen as(UUID user, UUID revision, String countKey) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new AuthenticatedUser(user, UUID.randomUUID(), "turn", "USER", Collections.emptySet()), null, List.of()));
        List<String> ids = revisionService.listRevisions(null, revision.toString(), null, null, null, null, null, null, null, null, null, null,
                        null, null, null, null, null, null, false, true, null, null, 1, 50)
                .data().stream().map(RevisionListItemResponse::id).toList();
        return new Seen(ids.contains(revision.toString()), revisionService.getPendingCounts().get(countKey));
    }

    @Test
    void sequentialReviewWaitsForOneReviewerAtATime() {
        long before = as(second, UUID.randomUUID(), "pendingReview").count();
        UUID revision = revision("PENDING_REVIEW", "SEQUENTIAL");
        participant(revision, first, "REVIEWER", 1);
        participant(revision, second, "REVIEWER", 2);

        assertThat(as(first, revision, "pendingReview").listed()).isTrue();
        assertThat(as(second, revision, "pendingReview")).isEqualTo(new Seen(false, before));

        sign(revision, first, "REVIEWED");
        assertThat(as(first, revision, "pendingReview").listed()).isFalse();
        assertThat(as(second, revision, "pendingReview")).isEqualTo(new Seen(true, before + 1));
    }

    @Test
    void parallelReviewWaitsForEveryReviewerWhoHasNotSigned() {
        UUID revision = revision("PENDING_REVIEW", "PARALLEL");
        participant(revision, first, "REVIEWER", 1);
        participant(revision, second, "REVIEWER", 2);

        assertThat(as(second, revision, "pendingReview").listed()).isTrue();
        sign(revision, second, "REVIEWED");
        assertThat(as(second, revision, "pendingReview").listed()).isFalse();
        assertThat(as(first, revision, "pendingReview").listed()).isTrue();
    }

    @Test
    void anApproverWhoHasSignedNoLongerSeesTheRevision() {
        long before = as(first, UUID.randomUUID(), "pendingApproval").count();
        UUID revision = revision("PENDING_APPROVAL", null);
        participant(revision, first, "APPROVER", 1);

        assertThat(as(first, revision, "pendingApproval")).isEqualTo(new Seen(true, before + 1));
        sign(revision, first, "APPROVED");
        assertThat(as(first, revision, "pendingApproval")).isEqualTo(new Seen(false, before));
    }
}
