package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.ai.AiProviderClient;
import jakarta.persistence.EntityNotFoundException;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;

/** The conversations a person keeps with the assistant: theirs only, and what they may no longer see is not shown again. */
@SpringBootTest
@Transactional
class AssistantHistoryIntegrationTest {
    private static final byte[] PNG = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

    @Autowired AssistantHistoryService history;
    @Autowired AssistantImages images;
    @Autowired UserAccountRepository users;
    @MockBean PermissionEvaluationService permissions;
    @MockBean com.eqms.service.ClamAvScanService scanner;

    private UserAccount owner;
    private UserAccount other;

    @BeforeEach
    void people() {
        owner = users.findAll().getFirst();
        other = new UserAccount();
        other.setId(UUID.randomUUID());
        when(permissions.hasPermission(any(), anyString())).thenReturn(true);
        when(scanner.scan(any())).thenReturn(com.eqms.service.ClamAvScanService.ScanResult.ofClean());
    }

    private static AssistantService.Answer answer(String kind, String subject) {
        var item = new AssistantService.Item("DOCUMENT_CONTROL", "REVISION", "PUBLISH", List.of("ANY"), "documents.revision.publish", "Publish Revision", false,
                "ANY", List.of(), List.of(), List.of("DCO profile"), "basis", List.of(), List.of(), List.of());
        return new AssistantService.Answer("OK", List.of(item), kind, subject, null);
    }

    private UUID say(UUID conversation, String question) {
        return history.record(owner, conversation, question, answer("CATALOGUE", null), List.of(), List.of(), null).conversationId();
    }

    @Test
    void theTurnsOfAConversationComeBackInOrder_underTheFirstQuestionAsItsTitle() {
        UUID conversation = say(null, "publish a document");
        say(conversation, "and approve it");

        assertThat(history.turns(owner, conversation)).extracting(AssistantHistoryService.Turn::question).containsExactly("publish a document", "and approve it");
        assertThat(history.page(owner, null, 1, 20).data()).extracting(AssistantHistoryService.Conversation::title).containsExactly("publish a document");
    }

    @Test
    void theAiIsToldOnlyTheLastTurnsItAnswered_oldestFirst_andOnlyOfTheOwnersConversation() {
        UUID conversation = say(null, "publish a document");
        for (int i = 1; i <= AssistantHistoryService.REMEMBERED_TURNS + 1; i++) {
            history.record(owner, conversation, "question " + i, new AssistantService.Answer("OK", List.of(), "CATALOGUE", null, "answer " + i), List.of(), List.of(), null);
        }
        history.record(owner, conversation, "off topic", AssistantService.Answer.of("OUT_OF_SCOPE"), List.of(), List.of(), null);

        var turns = history.recent(owner, conversation);

        assertThat(turns).hasSize(AssistantHistoryService.REMEMBERED_TURNS);
        assertThat(turns.getFirst()).isEqualTo(new AiProviderClient.Exchange("question 2", "answer 2"));
        assertThat(turns.getLast().answer()).isEqualTo("answer " + (AssistantHistoryService.REMEMBERED_TURNS + 1));
        assertThatThrownBy(() -> history.recent(other, conversation)).isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    void anEditedQuestionTakesThePlaceOfItsTurnAndOfTheLaterOnes() {
        UUID conversation = say(null, "publish a document");
        var second = history.record(owner, conversation, "and approve it", new AssistantService.Answer("OK", List.of(), "CATALOGUE", null, "old answer"), List.of(), List.of(), null);
        say(conversation, "and print it");

        // the AI service is told only what came before the edited question
        assertThat(history.recent(owner, conversation, second.messageId())).noneMatch(turn -> turn.answer().equals("old answer"));

        history.record(owner, conversation, "and approve it today", answer("CATALOGUE", null), List.of(), List.of(), null, second.messageId());

        assertThat(history.turns(owner, conversation)).extracting(AssistantHistoryService.Turn::question).containsExactly("publish a document", "and approve it today");
    }

    @Test
    void editingTheFirstQuestionRenamesTheConversation_andOnlyTheOwnerMayDoIt() {
        var first = history.record(owner, null, "publish a docment", answer("CATALOGUE", null), List.of(), List.of(), null);

        assertThatThrownBy(() -> history.record(other, first.conversationId(), "theirs", answer("CATALOGUE", null), List.of(), List.of(), null, first.messageId()))
                .isInstanceOf(EntityNotFoundException.class);

        history.record(owner, first.conversationId(), "publish a document", answer("CATALOGUE", null), List.of(), List.of(), null, first.messageId());

        assertThat(history.page(owner, null, 1, 20).data()).extracting(AssistantHistoryService.Conversation::title).containsExactly("publish a document");
        assertThat(history.turns(owner, first.conversationId())).hasSize(1);
    }

    @Test
    void theListIsSearchedAndPagedOnTheServer() {
        say(null, "first about copies");
        say(null, "second about training");
        say(null, "third about copies");

        assertThat(history.page(owner, "COPIES", 1, 20).data()).hasSize(2);
        var page = history.page(owner, null, 2, 2);
        assertThat(page.data()).hasSize(1);
        assertThat(page.pagination().total()).isEqualTo(3);
        assertThat(page.pagination().totalPages()).isEqualTo(2);
        assertThat(history.page(owner, "%", 1, 20).data()).isEmpty();
    }

    @Test
    void anotherPersonSeesNothing_andCanNeitherReadNorAddNorDelete() {
        var recorded = history.record(owner, null, "mine", answer("CATALOGUE", null), List.of(new AiProviderClient.Image("image/png", PNG)), List.of(), null);

        assertThat(history.page(other, null, 1, 20).data()).isEmpty();
        assertThatThrownBy(() -> history.turns(other, recorded.conversationId())).isInstanceOf(EntityNotFoundException.class);
        assertThatThrownBy(() -> history.requireOwn(other, recorded.conversationId())).isInstanceOf(EntityNotFoundException.class);
        assertThatThrownBy(() -> history.image(other, history.turns(owner, recorded.conversationId()).getFirst().attachments().getFirst().id())).isInstanceOf(EntityNotFoundException.class);
        assertThatThrownBy(() -> history.delete(other, recorded.conversationId())).isInstanceOf(EntityNotFoundException.class);
        assertThat(history.turns(owner, recorded.conversationId())).hasSize(1);
    }

    @Test
    void deletingAConversationRemovesItsTurns() {
        UUID conversation = say(null, "to be removed");

        history.delete(owner, conversation);

        assertThat(history.page(owner, null, 1, 20).data()).isEmpty();
        assertThatThrownBy(() -> history.turns(owner, conversation)).isInstanceOf(EntityNotFoundException.class);
    }

    @Test
    void severalImagesAreKept_andOfAFileOnlyItsName() {
        var picture = new AiProviderClient.Image("image/png", PNG);
        var file = new AssistantFiles.Read("lot list.csv", "text/csv", 12, "lot,1");

        var recorded = history.record(owner, null, "", answer("CATALOGUE", null), List.of(picture, picture), List.of(file), null);

        var kept = history.turns(owner, recorded.conversationId()).getFirst().attachments();
        assertThat(kept).extracting(AssistantHistoryService.Attachment::kind).containsExactly("IMAGE", "IMAGE", "FILE");
        assertThat(kept.getLast().name()).isEqualTo("lot list.csv");
        assertThat(history.image(owner, kept.getFirst().id()).data()).isEqualTo(PNG);
        assertThatThrownBy(() -> history.image(owner, kept.getLast().id())).isInstanceOf(EntityNotFoundException.class);
        assertThat(history.page(owner, null, 1, 20).data()).extracting(AssistantHistoryService.Conversation::title).containsExactly("lot list.csv");
    }

    @Test
    void whatThePersonMayNoLongerSee_isNotShownAgain() {
        UUID conversation = say(null, "publish a document");
        history.record(owner, conversation, "what can someone do", answer("PERSON", "someone.else"), List.of(), List.of(), null);
        history.record(owner, conversation, "what does the profile give", answer("PROFILE", "DCO profile"), List.of(), List.of(), null);
        when(permissions.hasPermission(any(), org.mockito.ArgumentMatchers.eq("settings.user.view"))).thenReturn(false);
        when(permissions.hasPermission(any(), org.mockito.ArgumentMatchers.eq("security.access_profiles.view"))).thenReturn(false);

        var turns = history.turns(owner, conversation);

        assertThat(turns.get(0).answer().path("items").path(0).path("grantingProfiles")).isEmpty();
        assertThat(turns.get(1).answer().path("status").asText()).isEqualTo("NOT_ALLOWED");
        assertThat(turns.get(1).answer().path("items")).isEmpty();
        assertThat(turns.get(2).answer().path("status").asText()).isEqualTo("NOT_ALLOWED");
        assertThat(turns.get(2).answer().path("items")).isEmpty();
    }

    @Test
    void withoutTheAssistantPermission_noHistoryIsGiven() {
        UUID conversation = say(null, "publish a document");
        when(permissions.hasPermission(any(), org.mockito.ArgumentMatchers.eq(AssistantService.PERMISSION_USE))).thenReturn(false);

        assertThatThrownBy(() -> history.page(owner, null, 1, 20)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> history.turns(owner, conversation)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void onlyARealImageOfAnAcceptedKindIsTaken() {
        assertThat(images.accept(Base64.getEncoder().encodeToString(PNG)).mediaType()).isEqualTo("image/png");
        assertThat(images.accept(null)).isNull();
        assertThatThrownBy(() -> images.accept(Base64.getEncoder().encodeToString("<svg onload=alert(1)></svg>".getBytes())))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> images.accept("not base64 !!")).isInstanceOf(IllegalArgumentException.class);
        when(scanner.scan(any())).thenReturn(com.eqms.service.ClamAvScanService.ScanResult.ofInfected("Eicar"));
        assertThatThrownBy(() -> images.accept(Base64.getEncoder().encodeToString(PNG))).hasMessageContaining("virus");
        byte[] huge = new byte[4 * 1024 * 1024 + 1];
        System.arraycopy(PNG, 0, huge, 0, PNG.length);
        assertThatThrownBy(() -> images.accept(Base64.getEncoder().encodeToString(huge))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aPersonRatesOnlyTheirOwnAnswers_andTheRatedOnesAreListed() {
        var recorded = history.record(owner, null, "wrong screen question", new AssistantService.Answer("OK", List.of(), "CATALOGUE", null, "the answer"), List.of(), List.of(), null);

        assertThatThrownBy(() -> history.rate(other, recorded.messageId(), "DOWN", null, null)).isInstanceOf(EntityNotFoundException.class);
        assertThatThrownBy(() -> history.rate(owner, recorded.messageId(), "MAYBE", null, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> history.rate(owner, recorded.messageId(), "DOWN", "BECAUSE", null)).isInstanceOf(IllegalArgumentException.class);
        history.rate(owner, recorded.messageId(), "DOWN", "WRONG_SCREEN", "  not that menu  ");

        assertThat(history.turns(owner, recorded.conversationId()).getFirst().rating()).isEqualTo("DOWN");
        var rated = history.rated("DOWN", 1, 10).data().getFirst();
        assertThat(rated.question()).isEqualTo("wrong screen question");
        assertThat(rated.answer()).isEqualTo("the answer");
        assertThat(rated.reason()).isEqualTo("WRONG_SCREEN");
        assertThat(rated.comment()).isEqualTo("not that menu");
        assertThat(history.rated("UP", 1, 10).data()).isEmpty();

        history.rate(owner, recorded.messageId(), null, null, null);
        assertThat(history.rated(null, 1, 10).data()).isEmpty();
    }

    @Test
    void aPinnedConversationStandsFirst_andARenameSurvivesAnEditOfItsFirstQuestion() {
        var first = history.record(owner, null, "older one", answer("CATALOGUE", null), List.of(), List.of(), null);
        say(say(null, "newer one"), "a second turn, so it is the later one");

        history.update(owner, first.conversationId(), "  Release of APD  ", true);

        assertThat(history.page(owner, null, 1, 20).data()).extracting(AssistantHistoryService.Conversation::title).containsExactly("Release of APD", "newer one");
        assertThat(history.page(owner, null, 1, 20).data().getFirst().pinned()).isTrue();
        // the one opened with the assistant is still the latest, not the pinned one
        assertThat(history.page(owner, null, 1, 1, true).data()).extracting(AssistantHistoryService.Conversation::title).containsExactly("newer one");

        history.record(owner, first.conversationId(), "older one, edited", answer("CATALOGUE", null), List.of(), List.of(), null, first.messageId());
        history.update(owner, first.conversationId(), null, false);

        assertThat(history.page(owner, null, 1, 20).data()).extracting(AssistantHistoryService.Conversation::title).contains("Release of APD");
        assertThat(history.page(owner, null, 1, 20).data()).noneMatch(AssistantHistoryService.Conversation::pinned);
    }

    @Test
    void onlyTheOwnerRenamesOrPins_andTheNameIsChecked() {
        UUID conversation = say(null, "mine");

        assertThatThrownBy(() -> history.update(other, conversation, "theirs", null)).isInstanceOf(EntityNotFoundException.class);
        assertThatThrownBy(() -> history.update(owner, conversation, "   ", null)).hasMessage("ASSISTANT_TITLE_INVALID");
        assertThatThrownBy(() -> history.update(owner, conversation, "x".repeat(81), null)).hasMessage("ASSISTANT_TITLE_INVALID");
    }
}
