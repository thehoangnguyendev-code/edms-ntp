package com.eqms.service.assistant;

import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.ai.AiAssistantService;
import com.eqms.service.ai.AiProviderClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The assistant: explains how to use the system to the person who asks. The AI service writes the answer from what AssistantKnowledge tells it; the
 * server adds, for the actions the answer names, whether the person holds the permission, the screen and the conditions, so those are never the AI's
 * own words. It only explains and points; it never acts. What a named Access Profile gives or a named person may do is answered by the server alone and
 * is never sent to the AI service.
 */
@Service
public class AssistantService {
    public static final String PERMISSION_USE = "security.assistant.use";
    static final int MAX_QUESTION = 300;
    static final int MAX_ITEMS = 5;
    static final int MAX_LISTED = 60;
    static final int MAX_TEXT = 20000;
    static final int MAX_SCREEN_TITLE = 200;
    static final int MAX_SCREEN_TEXT = 20000;
    /** The calls to the AI service for one question: up to three that read data, then the answer. */
    static final int MAX_ROUNDS = 4;
    static final int MAX_PER_ROUND = 4;

    private static final Pattern ACTIONS = Pattern.compile("(?im)^\\W{0,3}ACTIONS\\s*:(.*)$");
    private static final Pattern FOLLOW_UP = Pattern.compile("(?m)^[ \\t*#]*FOLLOW_UP[ \\t*]*:?[ \\t*]*$");
    private static final int MAX_FOLLOW_UPS = 5;
    private static final Pattern NUMBER = Pattern.compile("\\d{1,4}");

    public record Item(String moduleKey, String objectType, String actionCode, List<String> statuses, String permissionCode, String permissionName, boolean held,
                       String relationMatchRule, List<String> requiredRelations, List<String> forbiddenRelations, List<String> grantingProfiles, String basis,
                       List<AssistantPrerequisites.Step> setup, List<AssistantPrerequisites.Place> places, List<String> heldThrough) {}

    private static final Pattern LOOKUP = Pattern.compile("(?m)^\\s*LOOKUP\\s*:.*$");

    /**
     * lookups: the screens whose data was read for the answer; access: what the person could do then (see AssistantHistoryService.accessKey), null when
     * nothing was read.
     * status: OK, OUT_OF_SCOPE, NOT_ALLOWED, NOT_CONFIGURED, LIMIT_REACHED, AI_FAILED. kind: CATALOGUE (an answer about using the system), PROFILE (what
     * an Access Profile gives), PERSON (what a person may do). text: what the AI service wrote, with names to translate between double square brackets.
     */
    public record Answer(String status, List<Item> items, String kind, String subject, String text, List<String> followUps,
                         List<AssistantDocuments.Source> sources, List<String> lookups, String access) {
        public Answer(String status, List<Item> items, String kind, String subject, String text, List<String> followUps,
                      List<AssistantDocuments.Source> sources) {
            this(status, items, kind, subject, text, followUps, sources, List.of(), null);
        }

        public Answer(String status, List<Item> items, String kind, String subject, String text, List<String> followUps) {
            this(status, items, kind, subject, text, followUps, List.of());
        }

        public Answer(String status, List<Item> items, String kind, String subject, String text) {
            this(status, items, kind, subject, text, List.of());
        }

        static Answer of(String status) {
            return new Answer(status, List.of(), "CATALOGUE", null, null);
        }
    }

    private final AssistantCatalog catalog;
    private final PermissionEvaluationService permissions;
    private final com.eqms.repository.UserAccountRepository users;
    private final AssistantPrerequisites prerequisites;
    private final AssistantKnowledge knowledge;
    private final AiAssistantService ai;
    private final AssistantRecords records;
    private final AssistantDocuments documents;

    public AssistantService(AssistantCatalog catalog, PermissionEvaluationService permissions, com.eqms.repository.UserAccountRepository users,
                            AssistantPrerequisites prerequisites, AssistantKnowledge knowledge, AiAssistantService ai, AssistantRecords records,
                            AssistantDocuments documents) {
        this.catalog = catalog;
        this.permissions = permissions;
        this.users = users;
        this.prerequisites = prerequisites;
        this.knowledge = knowledge;
        this.ai = ai;
        this.records = records;
        this.documents = documents;
    }

    public void requireUse(UserAccount user) {
        if (user == null || user.getId() == null || !permissions.hasPermission(user, PERMISSION_USE)) {
            throw new AccessDeniedException("Assistant permission required");
        }
    }

    /** For the panel: whether the assistant is set up and can answer. */
    public boolean available(UserAccount user) {
        requireUse(user);
        return ai.ready();
    }

    /** For the panel: whether a file may be added to a question. */
    public boolean fileHelp(UserAccount user) {
        requireUse(user);
        return ai.filesReady();
    }

    /** For the panel: whether an image may be added to a question. */
    public boolean imageHelp(UserAccount user) {
        requireUse(user);
        return ai.imagesReady();
    }

    /** For the panel: whether the screen the person is looking at may be read. */
    public boolean screenHelp(UserAccount user) {
        requireUse(user);
        return ai.screenReady();
    }

    /** For the panel: whether a question may be asked about the open record. */
    public boolean recordHelp(UserAccount user) {
        requireUse(user);
        return ai.recordsReady();
    }

    /** For the panel: whether a question may be answered from the documents. */
    public boolean documentHelp(UserAccount user) {
        requireUse(user);
        return ai.documentsReady() && permissions.hasPermission(user, com.eqms.service.KnowledgeVisibilityService.KNOWLEDGE_VIEW_PERMISSION);
    }

    /** For the panel: whether data of the system may be read for a question. */
    public boolean lookupHelp(UserAccount user) {
        requireUse(user);
        return ai.lookupsReady();
    }

    public String model(UserAccount user) {
        requireUse(user);
        return ai.model();
    }

    /** The text of the screen the person is looking at, as their browser shows it. */
    public record Screen(String title, String text) {
        /** Cut to what is sent: a long screen is cut, not refused. */
        public Screen {
            title = title == null ? "" : title.strip();
            if (title.length() > MAX_SCREEN_TITLE) title = title.substring(0, MAX_SCREEN_TITLE);
            text = text == null ? "" : text.strip();
            if (text.length() > MAX_SCREEN_TEXT) text = text.substring(0, MAX_SCREEN_TEXT) + "\n(cut here: the screen is longer)";
        }
    }

    /** What the person asked to have looked at with this question: the record at this address of the application, and the documents. */
    public record Context(String record, boolean documents, List<AssistantFiles.Read> files, AssistantLookups.Session lookups, String length) {
        public Context(String record, boolean documents, List<AssistantFiles.Read> files, AssistantLookups.Session lookups) {
            this(record, documents, files, lookups, null);
        }

        public Context(String record, boolean documents, List<AssistantFiles.Read> files) {
            this(record, documents, files, null);
        }

        public Context(String record, boolean documents) {
            this(record, documents, List.of());
        }
    }

    public Answer ask(UserAccount user, String question, List<AiProviderClient.Image> images, Screen screen, List<AiProviderClient.Exchange> history,
                      java.util.function.Consumer<String> onText) {
        return ask(user, question, images, screen, null, history, onText);
    }

    /** onText: the words of the AI service as it writes them; the returned answer is the whole and checked one. */
    public Answer ask(UserAccount user, String question, List<AiProviderClient.Image> images, Screen screen, Context context,
                      List<AiProviderClient.Exchange> history, java.util.function.Consumer<String> onText) {
        requireUse(user);
        String text = question == null ? "" : question.trim();
        if (screen != null && screen.text().isEmpty()) screen = null;
        List<AiProviderClient.Image> pictures = images == null ? List.of() : images;
        List<AssistantFiles.Read> files = context == null || context.files() == null ? List.of() : context.files();
        if (pictures.isEmpty() && files.isEmpty() && screen == null && text.isEmpty()) throw new IllegalArgumentException("ASSISTANT_QUESTION_REQUIRED");
        if (text.length() > MAX_QUESTION) throw new IllegalArgumentException("ASSISTANT_QUESTION_TOO_LONG");
        if (!ai.ready()) return Answer.of("NOT_CONFIGURED");
        if (!pictures.isEmpty() && !ai.imagesReady()) throw new IllegalArgumentException("ASSISTANT_IMAGE_NOT_ALLOWED");
        if (!files.isEmpty() && !ai.filesReady()) throw new IllegalArgumentException("ASSISTANT_FILE_NOT_ALLOWED");
        if (screen != null && !ai.screenReady()) throw new IllegalArgumentException("ASSISTANT_SCREEN_NOT_ALLOWED");
        String record = context == null || context.record() == null || context.record().isBlank() ? null : context.record();
        boolean fromDocuments = context != null && context.documents();
        if (record != null && !ai.recordsReady()) throw new IllegalArgumentException("ASSISTANT_RECORD_NOT_ALLOWED");
        if (fromDocuments && !ai.documentsReady()) throw new IllegalArgumentException("ASSISTANT_DOCUMENTS_NOT_ALLOWED");
        AssistantLookups.Session lookups = context == null || !ai.lookupsReady() ? null : context.lookups();
        // with data to read, who may do what is answered by the AI service from that data, with the steps to change it
        if (lookups == null && pictures.isEmpty() && files.isEmpty() && screen == null && record == null && !fromDocuments) {
            Answer about = aboutProfileOrPerson(user, text, AssistantQuestion.fold(text));
            if (about != null) return about;
        }
        AssistantKnowledge.Prompt prompt = lookups == null ? knowledge.promptFor(user) : knowledge.promptFor(user, true);
        String asked = !text.isEmpty() ? text : "(No words: say what " + (!pictures.isEmpty() ? "the image" : !files.isEmpty() ? "the file" : "this screen") + " shows of this system and what can be done there.)";
        if (screen != null) asked += "\n\n<<SCREEN " + screen.title() + ">>\n" + screen.text().replace("<<", "< <") + "\n<<END OF SCREEN>>";
        for (AssistantFiles.Read file : files) {
            asked += "\n\n<<FILE " + file.name() + ">>\n" + file.text().replace("<<", "< <") + "\n<<END OF FILE>>";
        }
        if (record != null) {
            // read through the services of the screen: a record the person may not see ends the question here
            String about = records.describe(record).orElseThrow(() -> new IllegalArgumentException("ASSISTANT_RECORD_UNKNOWN"));
            asked += "\n\n(The person asking is " + user.getFullName() + ", user name " + user.getUsername() + ".)\n" + about;
        }
        List<AssistantDocuments.Source> sources = List.of();
        if (fromDocuments) {
            AssistantDocuments.Found found = documents.search(text);
            asked += "\n\n" + found.block();
            sources = found.sources();
        }
        List<AssistantDocuments.Source> sent = sources;
        // only the two words the panel offers; anything else is the usual length
        String length = context == null ? null : context.length();
        if ("SHORT".equals(length)) asked += "\n\n(Answer length: short. A few lines, only what is needed to act.)";
        if ("DETAILED".equals(length)) asked += "\n\n(Answer length: detailed. Give every step, the conditions and what happens next.)";
        var reply = ai.converse(user, prompt.system(), history, asked, pictures, new AssistantStream(onText));
        String turn = asked;
        for (int round = 1; lookups != null && round < MAX_ROUNDS && reply.outcome() == AiAssistantService.Outcome.ANSWERED; round++) {
            List<AssistantLookups.Request> wanted = AssistantLookups.requests(reply.text());
            if (wanted.isEmpty()) break;
            StringBuilder data = new StringBuilder(turn).append("\n\n(Read for this question:)\n");
            for (AssistantLookups.Request request : wanted.stream().limit(MAX_PER_ROUND).toList()) {
                // shown while the answer is awaited, with the words the AI service thinks
                if (onText instanceof AiProviderClient.Listener listener) listener.thought("» " + AssistantLookups.label(request.name()) + "\n");
                data.append(lookups.run(request)).append('\n');
            }
            turn = data.toString();
            String next = round + 1 == MAX_ROUNDS ? "\n(Answer the question now with what you have; no more LOOKUP lines.)"
                    : "\n(Answer the question now, or read more with LOOKUP lines only.)";
            reply = ai.continueQuestion(user, prompt.system(), history, turn + next, pictures, new AssistantStream(onText));
        }
        List<String> looked = lookups == null ? List.of() : lookups.read();
        return switch (reply.outcome()) {
            case ANSWERED -> lookedUp(user, withSources(read(user, prompt, reply.text()), sent), looked);
            case NOT_CONFIGURED -> Answer.of("NOT_CONFIGURED");
            case LIMIT_REACHED -> Answer.of("LIMIT_REACHED");
            case FAILED -> Answer.of("AI_FAILED");
        };
    }

    /** Keeps with the answer what was read for it, and what the person could do then. */
    private Answer lookedUp(UserAccount user, Answer answer, List<String> looked) {
        if (!"OK".equals(answer.status()) || looked.isEmpty()) return answer;
        return new Answer(answer.status(), answer.items(), answer.kind(), answer.subject(), answer.text(), answer.followUps(), answer.sources(), looked,
                AssistantHistoryService.accessKey(permissions.getPermissionCodes(user)));
    }

    /** The documents the answer names, with the pages that were given; when it names none, all that were given. */
    private static Answer withSources(Answer answer, List<AssistantDocuments.Source> sent) {
        if (!"OK".equals(answer.status()) || sent.isEmpty()) return answer;
        List<AssistantDocuments.Source> named = sent.stream().filter(source -> answer.text().contains(source.documentNumber())).toList();
        return new Answer(answer.status(), answer.items(), answer.kind(), answer.subject(), answer.text(), answer.followUps(), named.isEmpty() ? sent : named);
    }

    /** The reply of the AI service: the line naming the actions, then the answer. */
    private Answer read(UserAccount user, AssistantKnowledge.Prompt prompt, String reply) {
        List<AssistantCatalog.Entry> chosen = new ArrayList<>();
        Matcher line = ACTIONS.matcher(reply);
        if (line.find()) {
            Matcher number = NUMBER.matcher(line.group(1));
            while (number.find() && chosen.size() < MAX_ITEMS) {
                int index = Integer.parseInt(number.group()) - 1;
                if (index >= 0 && index < prompt.entries().size() && !chosen.contains(prompt.entries().get(index))) chosen.add(prompt.entries().get(index));
            }
        }
        String text = LOOKUP.matcher(ACTIONS.matcher(reply).replaceAll("")).replaceAll("").strip();
        List<String> next = List.of();
        Matcher after = FOLLOW_UP.matcher(text);
        if (after.find()) {
            next = questions(text.substring(after.end()));
            text = text.substring(0, after.start()).strip();
        }
        if (text.startsWith("OUT_OF_SCOPE")) return Answer.of("OUT_OF_SCOPE");
        if (text.isEmpty()) return Answer.of("AI_FAILED");
        if (text.length() > MAX_TEXT) text = text.substring(0, MAX_TEXT) + "…";
        return new Answer("OK", chosen.isEmpty() ? List.of() : items(user, chosen), "CATALOGUE", null, text, next);
    }

    /** The lines under FOLLOW_UP, without their bullets or numbers; what could not be asked (empty or too long) is left out. */
    private static List<String> questions(String lines) {
        return lines.lines().map(line -> line.replaceFirst("^\\s*(?:[-*•]|\\d+[.)])\\s*", "").replaceAll("^[\"“*\\s]+|[\"”*\\s]+$", ""))
                .filter(question -> !question.isEmpty() && question.length() <= MAX_QUESTION).distinct().limit(MAX_FOLLOW_UPS).toList();
    }

    private List<Item> items(UserAccount user, List<AssistantCatalog.Entry> chosen) {
        boolean mayNameProfiles = permissions.hasPermission(user, "security.access_profiles.view");
        List<Item> items = new ArrayList<>();
        var setup = prerequisites.stepsFor(user, chosen.stream().map(AssistantCatalog.Entry::permissionCode).toList());
        var places = prerequisites.placesFor(user, chosen);
        var own = catalog.profilesByPermissionOf(user.getId());
        for (AssistantCatalog.Entry e : chosen) {
            boolean held = permissions.hasPermission(user, e.permissionCode());
            List<String> profiles = !held && mayNameProfiles ? catalog.profilesGranting(e.permissionCode()) : List.of();
            items.add(item(e, held, profiles, setup.getOrDefault(e.permissionCode(), List.of()), places.getOrDefault(e.permissionCode(), List.of()),
                    held ? own.getOrDefault(e.permissionCode(), List.of()) : List.of()));
        }
        return List.copyOf(items);
    }

    private static Item item(AssistantCatalog.Entry e, boolean held, List<String> profiles, List<AssistantPrerequisites.Step> setup,
                             List<AssistantPrerequisites.Place> places, List<String> heldThrough) {
        return new Item(e.moduleKey(), e.objectType(), e.actionCode(), e.statuses(), e.permissionCode(), e.permissionName(), held, e.matchRule(),
                e.relations().stream().filter(r -> !r.forbidden()).map(AssistantCatalog.Relation::name).toList(),
                e.relations().stream().filter(AssistantCatalog.Relation::forbidden).map(AssistantCatalog.Relation::name).toList(),
                profiles, e.permissionOnly() ? "Permission " + e.permissionCode() : "Workflow policy " + e.objectType() + " / " + e.actionCode(), setup, places, heldThrough);
    }

    /** "What does the profile X give" / "what can person Y do". Null for every other question, which the AI service answers. */
    private Answer aboutProfileOrPerson(UserAccount asker, String question, String folded) {
        if (!AssistantQuestion.asksWhatIsAllowed(folded)) return null;
        UserAccount target = null;
        for (String token : question.split("[\\s,?!;:]+")) {
            if (token.length() < 3 || token.length() > 100) continue;
            target = users.findByUsernameIgnoreCase(token.replaceAll("[.]+$", "")).orElse(null);
            if (target != null) break;
        }
        // a username wins over a profile name that it contains
        String profile = target != null ? null : catalog.activeProfileNames().stream()
                .filter(n -> { String f = AssistantQuestion.fold(n.replace("(standard profile)", "")); return f.length() >= 3 && (" " + folded + " ").contains(" " + f + " "); })
                .findFirst().orElse(null);
        if (profile != null) {
            if (!permissions.hasPermission(asker, "security.access_profiles.view")) return new Answer("NOT_ALLOWED", List.of(), "PROFILE", profile, null);
            Set<String> codes = catalog.permissionCodesOfProfile(profile);
            return new Answer("OK", listed(catalog.entries().stream().filter(e -> codes.contains(e.permissionCode())).toList()), "PROFILE", profile, null);
        }
        if (target == null) return null;
        if (!target.getId().equals(asker.getId()) && !permissions.hasPermission(asker, "settings.user.view")) {
            return new Answer("NOT_ALLOWED", List.of(), "PERSON", target.getUsername(), null);
        }
        UserAccount subject = target;
        return new Answer("OK", listed(catalog.entries().stream().filter(e -> permissions.hasPermission(subject, e.permissionCode())).toList()), "PERSON", subject.getUsername(), null);
    }

    private static List<Item> listed(List<AssistantCatalog.Entry> entries) {
        return entries.stream().limit(MAX_LISTED).map(e -> item(e, true, List.of(), List.of(), List.of(), List.of())).toList();
    }
}
