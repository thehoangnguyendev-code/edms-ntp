package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.transaction.annotation.Transactional;

/** What the AI service is told about the system, built from the live catalogue and the menu of the person. */
@SpringBootTest
@Transactional
class AssistantKnowledgeIntegrationTest {

    @Autowired AssistantKnowledge knowledge;
    @Autowired UserAccountRepository users;
    @MockBean PermissionEvaluationService permissions;

    @Test
    void thePromptHoldsTheRules_theGuide_theActions_andWhatThePersonHolds_butNothingAboutWhoTheyAre() {
        UserAccount asker = users.findAll().getFirst();
        when(permissions.hasPermission(any(), anyString())).thenReturn(false);
        when(permissions.hasPermission(asker, "documents.revision.approve")).thenReturn(true);

        AssistantKnowledge.Prompt prompt = knowledge.promptFor(asker);

        assertThat(prompt.system()).contains("OUT_OF_SCOPE", "ACTIONS:", "[[", "Ready for Publishing", "documents.revision.approve",
                // how the modules hang together, worked out from the running application
                "# Modules and how they are connected", "Training Management: connected with");
        assertThat(prompt.entries()).isNotEmpty();
        // one numbered line for each entry, so the number the AI returns means that entry
        assertThat(prompt.system()).contains("\n1. ", "\n" + prompt.entries().size() + ". ");
        assertThat(prompt.system().lines().filter(l -> l.contains("documents.revision.approve") && l.matches("^\\d+\\. .*"))).allMatch(l -> l.matches(".*\\| held( through .*)?$"));
        assertThat(prompt.system()).doesNotContain(asker.getUsername() + " ", asker.getEmail() == null ? "@@none" : asker.getEmail());
    }

    @Test
    void whichAccessProfileGivesWhatIsLacking_isToldOnlyToWhoMayOpenAccessProfiles() {
        UserAccount asker = users.findAll().getFirst();
        when(permissions.hasPermission(any(), anyString())).thenReturn(false);

        assertThat(knowledge.promptFor(asker).system()).contains("# This person", "Access Profiles:").doesNotContain(", given by ");

        when(permissions.hasPermission(asker, "security.access_profiles.view")).thenReturn(true);
        assertThat(knowledge.promptFor(asker).system()).contains("| not held, given by ");
    }
}
