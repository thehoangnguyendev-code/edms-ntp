package com.eqms.service.assistant;

import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/**
 * The core of the assistant (plan step 8, decisions D11-D14): answers "what do I need to do X" from the live action catalogue, for the person who asks.
 * Plain code, the same question gives the same answer. It only explains and points; it never acts. It says whether the asker holds the permission, never
 * who else does. The Access Profiles that grant a permission are named only to a person who may open Access Profiles.
 */
@Service
public class AssistantService {
    public static final String PERMISSION_USE = "security.assistant.use";
    static final int MAX_QUESTION = 300;
    static final int MAX_ITEMS = 3;

    public record Item(String moduleKey, String objectType, String actionCode, List<String> statuses, String permissionCode, String permissionName, boolean held,
                       String relationMatchRule, List<String> requiredRelations, List<String> forbiddenRelations, List<String> grantingProfiles, String basis) {}

    public record Answer(String status, List<Item> items) {}

    private final AssistantCatalog catalog;
    private final PermissionEvaluationService permissions;

    public AssistantService(AssistantCatalog catalog, PermissionEvaluationService permissions) {
        this.catalog = catalog;
        this.permissions = permissions;
    }

    public Answer ask(UserAccount user, String question) {
        if (user == null || user.getId() == null || !permissions.hasPermission(user, PERMISSION_USE)) {
            throw new AccessDeniedException("Assistant permission required");
        }
        if (question == null || question.isBlank()) throw new IllegalArgumentException("ASSISTANT_QUESTION_REQUIRED");
        if (question.length() > MAX_QUESTION) throw new IllegalArgumentException("ASSISTANT_QUESTION_TOO_LONG");
        Set<String> words = AssistantQuestion.words(question);
        if (words.isEmpty()) return new Answer("NO_MATCH", List.of());

        Set<String> topics = new java.util.LinkedHashSet<>(words);
        topics.retainAll(Set.of("training", "report", "audit"));

        Set<String> verbs = new java.util.LinkedHashSet<>(words);
        verbs.retainAll(AssistantQuestion.VERBS);

        record Scored(AssistantCatalog.Entry entry, int score) {}
        List<Scored> scored = new ArrayList<>();
        for (AssistantCatalog.Entry entry : catalog.entries()) {
            Set<String> tokens = new java.util.HashSet<>(java.util.Arrays.asList(AssistantQuestion.fold(entry.searchText()).split(" ")));
            // a named module (training, report, audit) limits the answer to that module, so "view training" never returns a Document Control view
            if (!topics.isEmpty() && topics.stream().noneMatch(t -> matches(tokens, t))) continue;
            // the action the question names must be the action of the entry (its action code, permission code or permission name), not only a word near it
            if (!verbs.isEmpty()) {
                Set<String> actionTokens = new java.util.HashSet<>(java.util.Arrays.asList(AssistantQuestion.fold(entry.actionCode() + " " + entry.permissionCode() + " " + (entry.permissionName() == null ? "" : entry.permissionName())).split(" ")));
                if (verbs.stream().noneMatch(v -> matches(actionTokens, v))) continue;
            }
            int score = 0;
            for (String word : words) if (matches(tokens, word)) score++;
            if (score > 0) scored.add(new Scored(entry, score));
        }
        // the entry that matches most of the question first; the same score keeps the catalogue order, so the answer is stable
        scored.sort(Comparator.comparingInt(Scored::score).reversed());
        boolean mayNameProfiles = permissions.hasPermission(user, "security.access_profiles.view");
        List<Item> items = new ArrayList<>();
        int best = scored.isEmpty() ? 0 : scored.getFirst().score();
        for (Scored s : scored) {
            if (items.size() >= MAX_ITEMS || s.score() < best) break;
            AssistantCatalog.Entry e = s.entry();
            boolean held = permissions.hasPermission(user, e.permissionCode());
            List<String> profiles = !held && mayNameProfiles ? catalog.profilesGranting(e.permissionCode()) : List.of();
            items.add(new Item(e.moduleKey(), e.objectType(), e.actionCode(), e.statuses(), e.permissionCode(), e.permissionName(), held, e.matchRule(),
                    e.relations().stream().filter(r -> !r.forbidden()).map(AssistantCatalog.Relation::name).toList(),
                    e.relations().stream().filter(AssistantCatalog.Relation::forbidden).map(AssistantCatalog.Relation::name).toList(),
                    profiles, e.permissionOnly() ? "Permission " + e.permissionCode() : "Workflow policy " + e.objectType() + " / " + e.actionCode()));
        }
        return new Answer(items.isEmpty() ? "NO_MATCH" : "OK", List.copyOf(items));
    }

    static boolean matches(Set<String> tokens, String word) {
        for (String token : tokens) {
            if (token.equals(word)) return true;
            if (word.length() >= 4 && token.length() >= 4 && (token.startsWith(word) || word.startsWith(token))) return true;
        }
        return false;
    }
}
