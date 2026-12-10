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
                       String relationMatchRule, List<String> requiredRelations, List<String> forbiddenRelations, List<String> grantingProfiles, String basis,
                       List<AssistantPrerequisites.Step> setup) {}

    /**
     * kind: CATALOGUE (what is needed to do something), PROFILE (what an Access Profile gives), PERSON (what a person may do). explain: the question asked why
     * something is not possible. asksSetup: it asked how to do it, or what has to be set up first.
     */
    public record Answer(String status, List<Item> items, String kind, String subject, boolean explain, boolean asksSetup) {
        public Answer(String status, List<Item> items) {
            this(status, items, "CATALOGUE", null, false, false);
        }

        public Answer(String status, List<Item> items, String kind, String subject, boolean explain) {
            this(status, items, kind, subject, explain, false);
        }
    }

    private final AssistantCatalog catalog;
    private final PermissionEvaluationService permissions;
    private final com.eqms.repository.UserAccountRepository users;
    private final AssistantPrerequisites prerequisites;

    public AssistantService(AssistantCatalog catalog, PermissionEvaluationService permissions, com.eqms.repository.UserAccountRepository users,
                            AssistantPrerequisites prerequisites) {
        this.prerequisites = prerequisites;
        this.catalog = catalog;
        this.permissions = permissions;
        this.users = users;
    }

    public Answer ask(UserAccount user, String question) {
        if (user == null || user.getId() == null || !permissions.hasPermission(user, PERMISSION_USE)) {
            throw new AccessDeniedException("Assistant permission required");
        }
        if (question == null || question.isBlank()) throw new IllegalArgumentException("ASSISTANT_QUESTION_REQUIRED");
        if (question.length() > MAX_QUESTION) throw new IllegalArgumentException("ASSISTANT_QUESTION_TOO_LONG");
        String folded = AssistantQuestion.fold(question);
        if (AssistantQuestion.asksWhatIsAllowed(folded)) {
            Answer about = aboutProfileOrPerson(user, question, folded);
            if (about != null) return about;
        }
        boolean explain = AssistantQuestion.asksWhy(folded);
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
            for (String word : words) if (matches(tokens, word)) score += 2;
            // the action code is the verb itself (PUBLISH for "publish") breaks a tie against an entry that only mentions the verb in a longer name
            if (score > 0 && verbs.stream().anyMatch(v -> java.util.Arrays.asList(AssistantQuestion.fold(entry.actionCode()).split(" ")).contains(v))) score += 1;
            if (score > 0) scored.add(new Scored(entry, score));
        }
        // the entry that matches most of the question first; the same score keeps the catalogue order, so the answer is stable
        scored.sort(Comparator.comparingInt(Scored::score).reversed());
        boolean mayNameProfiles = permissions.hasPermission(user, "security.access_profiles.view");
        List<Item> items = new ArrayList<>();
        int best = scored.isEmpty() ? 0 : scored.getFirst().score();
        List<AssistantCatalog.Entry> chosen = scored.stream().filter(s -> s.score() >= best).limit(MAX_ITEMS).map(Scored::entry).toList();
        var setup = prerequisites.stepsFor(user, chosen.stream().map(AssistantCatalog.Entry::permissionCode).toList());
        for (AssistantCatalog.Entry e : chosen) {
            boolean held = permissions.hasPermission(user, e.permissionCode());
            List<String> profiles = !held && mayNameProfiles ? catalog.profilesGranting(e.permissionCode()) : List.of();
            items.add(new Item(e.moduleKey(), e.objectType(), e.actionCode(), e.statuses(), e.permissionCode(), e.permissionName(), held, e.matchRule(),
                    e.relations().stream().filter(r -> !r.forbidden()).map(AssistantCatalog.Relation::name).toList(),
                    e.relations().stream().filter(AssistantCatalog.Relation::forbidden).map(AssistantCatalog.Relation::name).toList(),
                    profiles, e.permissionOnly() ? "Permission " + e.permissionCode() : "Workflow policy " + e.objectType() + " / " + e.actionCode(),
                    setup.getOrDefault(e.permissionCode(), List.of())));
        }
        return new Answer(items.isEmpty() ? "NO_MATCH" : "OK", List.copyOf(items), "CATALOGUE", null, explain, AssistantQuestion.asksSetup(folded));
    }

    static final int MAX_LISTED = 60;

    /** "What does the profile X give" / "what can person Y do" / "what can I do": a profile or a person named in the question. Null when the question names neither. */
    private Answer aboutProfileOrPerson(UserAccount asker, String question, String folded) {
        UserAccount target = null;
        for (String token : question.trim().split("[\\s,?!;:]+")) {
            if (token.length() < 3 || token.length() > 100) continue;
            target = users.findByUsernameIgnoreCase(token.replaceAll("[.]+$", "")).orElse(null);
            if (target != null) break;
        }
        String profile = catalog.activeProfileNames().stream()
                .filter(n -> { String f = AssistantQuestion.fold(n.replace("(standard profile)", "")); return f.length() >= 3 && (" " + folded + " ").contains(" " + f + " "); })
                .findFirst().orElse(null);
        if (target == null && profile != null) {
            if (!permissions.hasPermission(asker, "security.access_profiles.view")) return new Answer("NOT_ALLOWED", List.of(), "PROFILE", profile, false);
            Set<String> codes = catalog.permissionCodesOfProfile(profile);
            return new Answer("OK", listed(catalog.entries().stream().filter(e -> codes.contains(e.permissionCode())).toList(), true), "PROFILE", profile, false);
        }
        boolean self = target == null && AssistantQuestion.asksAboutSelf(folded);
        if (target == null && !self) return null;
        if (target != null && !target.getId().equals(asker.getId()) && !permissions.hasPermission(asker, "settings.user.view")) {
            return new Answer("NOT_ALLOWED", List.of(), "PERSON", target.getUsername(), false);
        }
        UserAccount subject = self ? asker : target;
        return new Answer("OK", listed(catalog.entries().stream().filter(e -> permissions.hasPermission(subject, e.permissionCode())).toList(), true), "PERSON", subject.getUsername(), false);
    }

    private List<Item> listed(List<AssistantCatalog.Entry> entries, boolean held) {
        return entries.stream().limit(MAX_LISTED).map(e -> new Item(e.moduleKey(), e.objectType(), e.actionCode(), e.statuses(), e.permissionCode(), e.permissionName(), held, e.matchRule(),
                e.relations().stream().filter(r -> !r.forbidden()).map(AssistantCatalog.Relation::name).toList(),
                e.relations().stream().filter(AssistantCatalog.Relation::forbidden).map(AssistantCatalog.Relation::name).toList(), List.of(),
                e.permissionOnly() ? "Permission " + e.permissionCode() : "Workflow policy " + e.objectType() + " / " + e.actionCode(), List.of())).toList();
    }

    static boolean matches(Set<String> tokens, String word) {
        for (String token : tokens) {
            if (token.equals(word)) return true;
            if (word.length() >= 4 && token.length() >= 4 && (token.startsWith(word) || word.startsWith(token))) return true;
        }
        return false;
    }
}
