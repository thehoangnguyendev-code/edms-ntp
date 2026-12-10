package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

class AssistantServiceTest {

    private final AssistantCatalog catalog = mock(AssistantCatalog.class);
    private final PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
    private final com.eqms.repository.UserAccountRepository users = mock(com.eqms.repository.UserAccountRepository.class);
    private final AssistantPrerequisites prerequisites = mock(AssistantPrerequisites.class);
    private final AssistantService service = new AssistantService(catalog, permissions, users, prerequisites);
    private UserAccount user;

    private static AssistantCatalog.Entry entry(String object, String action, String permission, String name, AssistantCatalog.Relation... relations) {
        return new AssistantCatalog.Entry("DOCUMENT_CONTROL", object, action, List.of("PENDING_APPROVAL"), permission, name, "ANY", List.of(relations));
    }

    @BeforeEach
    void setUp() {
        user = new UserAccount();
        user.setId(UUID.randomUUID());
        when(permissions.hasPermission(user, AssistantService.PERMISSION_USE)).thenReturn(true);
        when(catalog.entries()).thenReturn(List.of(
                entry("REVISION", "COMPLETE_APPROVAL", "documents.revision.approve", "Approve Revision",
                        new AssistantCatalog.Relation("ASSIGNED_APPROVER", "Assigned approver", false), new AssistantCatalog.Relation("AUTHOR", "Author", true)),
                entry("REVISION", "COMPLETE_REVIEW", "documents.revision.review", "Review Revision"),
                entry("TRAINING_MATRIX_VERSION", "APPROVE", "training.matrix.approve", "Approve Training Matrix")));
    }

    @Test
    void theSetupStepsOfAnActionComeWithIt_andAnActionWithoutAnEntryHasNone() {
        AssistantPrerequisites.Step step = new AssistantPrerequisites.Step("An approver is saved.", List.of("Document Control"), "/documents/all", false);
        when(prerequisites.stepsFor(org.mockito.ArgumentMatchers.eq(user), org.mockito.ArgumentMatchers.anyList()))
                .thenReturn(java.util.Map.of("documents.revision.approve", List.of(step)));

        AssistantService.Answer asked = service.ask(user, "how do I approve a revision");
        assertThat(asked.asksSetup()).isTrue();
        assertThat(asked.items().getFirst().setup()).containsExactly(step);

        AssistantService.Answer review = service.ask(user, "review a revision");
        assertThat(review.asksSetup()).isFalse();
        assertThat(review.items().getFirst().setup()).isEmpty();
    }

    @Test
    void withoutThePermission_nothingIsAnswered() {
        UserAccount other = new UserAccount();
        other.setId(UUID.randomUUID());
        assertThatThrownBy(() -> service.ask(other, "approve")).isInstanceOf(AccessDeniedException.class);
        verify(catalog, never()).entries();
    }

    @Test
    void aVietnameseQuestion_findsTheApproval_andSaysWhetherTheAskerHoldsIt() {
        when(permissions.hasPermission(user, "documents.revision.approve")).thenReturn(false);
        AssistantService.Answer answer = service.ask(user, "Tôi muốn phê duyệt tài liệu");
        assertThat(answer.status()).isEqualTo("OK");
        AssistantService.Item first = answer.items().getFirst();
        assertThat(first.actionCode()).isEqualTo("COMPLETE_APPROVAL");
        assertThat(first.held()).isFalse();
        assertThat(first.requiredRelations()).containsExactly("Assigned approver");
        assertThat(first.forbiddenRelations()).containsExactly("Author");
    }

    @Test
    void aNamedModule_limitsTheAnswerToThatModule() {
        when(catalog.entries()).thenReturn(List.of(
                entry("CONTROLLED_COPY", "PREVIEW_FILE", "documents.controlled_copy.view_file", "View Controlled Copy File"),
                entry("TRAINING_ACTIVITY", "VIEW", "training.activity.view", "View Training Activities")));
        AssistantService.Answer answer = service.ask(user, "Tôi xem được đào tạo không?");
        assertThat(answer.items()).extracting(AssistantService.Item::objectType).containsExactly("TRAINING_ACTIVITY");
    }

    @Test
    void profilesThatGiveThePermission_areNamedOnlyToSomeoneWhoMayOpenAccessProfiles() {
        when(catalog.profilesGranting("documents.revision.approve")).thenReturn(List.of("Approver"));
        assertThat(service.ask(user, "approve revision").items().getFirst().grantingProfiles()).isEmpty();
        when(permissions.hasPermission(user, "security.access_profiles.view")).thenReturn(true);
        assertThat(service.ask(user, "approve revision").items().getFirst().grantingProfiles()).containsExactly("Approver");
    }

    @Test
    void aProfileIsNotListedWhenTheAskerAlreadyHoldsThePermission() {
        when(permissions.hasPermission(user, "security.access_profiles.view")).thenReturn(true);
        when(permissions.hasPermission(user, "documents.revision.approve")).thenReturn(true);
        AssistantService.Item item = service.ask(user, "approve revision").items().getFirst();
        assertThat(item.held()).isTrue();
        assertThat(item.grantingProfiles()).isEmpty();
        verify(catalog, never()).profilesGranting("documents.revision.approve");
    }

    @Test
    void aQuestionAboutSomethingTheCatalogDoesNotKnow_saysSoInsteadOfGuessing() {
        assertThat(service.ask(user, "bake a cake").status()).isEqualTo("NO_MATCH");
        assertThat(service.ask(user, "bake a cake").items()).isEmpty();
    }

    @Test
    void theSameQuestion_givesTheSameAnswer() {
        assertThat(service.ask(user, "I want to approve")).isEqualTo(service.ask(user, "I want to approve"));
    }

    @Test
    void emptyAndOverlongQuestions_areRefused() {
        assertThatThrownBy(() -> service.ask(user, "  ")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.ask(user, "a".repeat(AssistantService.MAX_QUESTION + 1))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void foldingRemovesAccentsAndMapsVietnameseWords() {
        assertThat(AssistantQuestion.fold("Phê duyệt Đào tạo")).isEqualTo("phe duyet dao tao");
        assertThat(AssistantQuestion.words("rà soát tài liệu")).contains("review", "document", "revision");
    }

    @Test
    void theActionOfTheQuestionMustBeTheActionOfTheAnswer_soCreatingADocumentIsNotSubmittingForReview() {
        when(catalog.entries()).thenReturn(List.of(
                entry("REVISION", "GENERATE_REVIEW_SNAPSHOT", "documents.revision.submit_review", "Submit Revision for Review"),
                new AssistantCatalog.Entry("DOCUMENTS", "DOCUMENT", "CREATE", List.of("ANY"), "documents.document.create", "Create Document Shell", "ANY", List.of(), true)));
        AssistantService.Answer answer = service.ask(user, "tôi muốn tạo tài liệu");
        assertThat(answer.items()).extracting(AssistantService.Item::permissionCode).containsExactly("documents.document.create");
        assertThat(answer.items().getFirst().basis()).startsWith("Permission ");
    }

    @Test
    void aQuestionWhoseActionNoEntryHas_hasNoAnswer() {
        when(catalog.entries()).thenReturn(List.of(entry("REVISION", "GENERATE_REVIEW_SNAPSHOT", "documents.revision.submit_review", "Submit Revision for Review")));
        assertThat(service.ask(user, "tôi muốn tạo tài liệu").status()).isEqualTo("NO_MATCH");
    }

    @Test
    void publishingAndUsersAreUnderstoodInVietnamese() {
        when(catalog.entries()).thenReturn(List.of(
                entry("REVISION", "PUBLISH", "documents.revision.publish", "Publish Revision"),
                entry("REVISION", "COMPLETE_APPROVAL", "documents.revision.approve", "Approve Revision"),
                new AssistantCatalog.Entry("SETTINGS", "USER", "CREATE", List.of("ANY"), "settings.user.create", "Create Users", "ANY", List.of(), true),
                new AssistantCatalog.Entry("DOCUMENTS", "DOCUMENT", "CREATE", List.of("ANY"), "documents.document.create", "Create Document Shell", "ANY", List.of(), true)));
        assertThat(service.ask(user, "tôi muốn ban hành tài liệu").items()).extracting(AssistantService.Item::actionCode).containsExactly("PUBLISH");
        assertThat(service.ask(user, "tôi muốn tạo người dùng").items()).extracting(AssistantService.Item::permissionCode).containsExactly("settings.user.create");
    }

    @Test
    void whatAProfileGives_isShownOnlyToSomeoneWhoMayOpenAccessProfiles() {
        when(catalog.activeProfileNames()).thenReturn(List.of("Approver"));
        when(catalog.permissionCodesOfProfile("Approver")).thenReturn(java.util.Set.of("documents.revision.approve"));
        assertThat(service.ask(user, "hồ sơ Approver làm được gì").status()).isEqualTo("NOT_ALLOWED");
        when(permissions.hasPermission(user, "security.access_profiles.view")).thenReturn(true);
        AssistantService.Answer answer = service.ask(user, "hồ sơ Approver làm được gì");
        assertThat(answer.kind()).isEqualTo("PROFILE");
        assertThat(answer.subject()).isEqualTo("Approver");
        assertThat(answer.items()).extracting(AssistantService.Item::permissionCode).containsExactly("documents.revision.approve");
    }

    @Test
    void whatAPersonMayDo_needsTheUserViewPermission_andWhatIMayDoNeedsNothing() {
        UserAccount other = new UserAccount();
        other.setId(UUID.randomUUID());
        other.setUsername("approver.test1");
        when(users.findByUsernameIgnoreCase("approver.test1")).thenReturn(java.util.Optional.of(other));
        when(permissions.hasPermission(other, "documents.revision.approve")).thenReturn(true);
        assertThat(service.ask(user, "approver.test1 làm được gì").status()).isEqualTo("NOT_ALLOWED");
        when(permissions.hasPermission(user, "settings.user.view")).thenReturn(true);
        AssistantService.Answer answer = service.ask(user, "approver.test1 làm được gì");
        assertThat(answer.kind()).isEqualTo("PERSON");
        assertThat(answer.items()).extracting(AssistantService.Item::permissionCode).containsExactly("documents.revision.approve");

        when(permissions.hasPermission(user, "documents.revision.review")).thenReturn(true);
        AssistantService.Answer mine = service.ask(user, "tôi làm được gì");
        assertThat(mine.kind()).isEqualTo("PERSON");
        assertThat(mine.items()).extracting(AssistantService.Item::permissionCode).containsExactly("documents.revision.review");
    }

    @Test
    void aWhyQuestionIsMarkedSoTheScreenCanSayWhy() {
        assertThat(service.ask(user, "vì sao tôi không phê duyệt được tài liệu").explain()).isTrue();
        assertThat(service.ask(user, "tôi muốn phê duyệt tài liệu").explain()).isFalse();
    }

    @Test
    void aUsernameWinsOverAProfileNameThatItContains() {
        UserAccount other = new UserAccount();
        other.setId(UUID.randomUUID());
        other.setUsername("approver.test1");
        when(users.findByUsernameIgnoreCase("approver.test1")).thenReturn(java.util.Optional.of(other));
        when(catalog.activeProfileNames()).thenReturn(List.of("Approver"));
        when(permissions.hasPermission(user, "settings.user.view")).thenReturn(true);
        when(permissions.hasPermission(user, "security.access_profiles.view")).thenReturn(true);
        assertThat(service.ask(user, "approver.test1 làm được gì").kind()).isEqualTo("PERSON");
    }
}
