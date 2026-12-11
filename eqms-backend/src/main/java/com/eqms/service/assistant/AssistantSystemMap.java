package com.eqms.service.assistant;

import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.util.ClassUtils;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * How the modules of the system hang together, worked out from the running application: what the records of a module point at (foreign keys), which
 * services call which, the lifecycle read from the live policies, the notices that can be sent and the scheduled work. Nothing here is written by
 * hand, so a new module, link or notice shows without anybody describing it. Structure only: no record, no name of a person.
 */
@Component
public class AssistantSystemMap {

    public record Link(String from, String to) {}

    public record Event(String code, String name, String description) {}

    public record Step(String record, String action, List<String> statuses) {}

    public record Facts(List<String> tables, List<Link> links, List<Link> calls, List<Event> events, List<String> jobs, List<Step> steps) {}

    private static final String OTHER = "Settings & System";

    /** In this order: the first pattern that matches the name (of a table, a class or a notice, in snake case) names the module. */
    private static final Map<String, Pattern> MODULES = new LinkedHashMap<>();

    static {
        module("Training Management", "training");
        module("Online Records", "online_record|executed_record");
        module("Knowledge Base", "knowledge");
        module("Reports", "report");
        module("Audit Trail", "audit");
        module("Notifications", "notification|email|in_app|system_announcement|user_notification|async_email");
        module("Backup & Restore", "backup|restore");
        module("Document Control", "document|revision|controlled_copy|uncontrolled|publishing|object_number|object_version");
        module("Security & Authorization", "access|permission|authorization|workflow|sod|separation|role|user_access|time_limited|auth|mfa|login|"
                + "password|capability|administrative_network|electronic_signature|used_signature|object_access|security");
        module("Users", "app_user|user");
        module("Dashboard", "dashboard");
        module("Assistant", "ai_|assistant");
    }

    /** Every module uses these, so a connection with them says nothing about a module. */
    private static final Set<String> EVERYWHERE = Set.of("Users", "Security & Authorization", "Audit Trail");

    /** Work that only keeps the application running. */
    private static final Pattern PLUMBING = Pattern.compile("heartbeat|sample|dispatch|consume|cleanup.*|push|resumePendingJobs|removeAbandonedSpools|purgeExpired|scheduleSample");

    private final JdbcTemplate jdbc;
    private final ApplicationContext context;
    private final AssistantCatalog catalog;

    public AssistantSystemMap(JdbcTemplate jdbc, ApplicationContext context, AssistantCatalog catalog) {
        this.jdbc = jdbc;
        this.context = context;
        this.catalog = catalog;
    }

    public String overview() {
        return overview(facts());
    }

    /** One module by its name; the overview when there is no such module. */
    public String describe(String module) {
        Facts facts = facts();
        return module == null || module.isBlank() ? overview(facts) : module(facts, module);
    }

    private Facts facts() {
        List<String> tables = jdbc.queryForList("select table_name from information_schema.tables where table_schema = current_schema() "
                + "and table_type = 'BASE TABLE' order by 1", String.class);
        List<Link> links = jdbc.query("select distinct c.conrelid::regclass::text, c.confrelid::regclass::text from pg_constraint c "
                        + "where c.contype = 'f' and c.connamespace = current_schema()::regnamespace order by 1, 2",
                (row, i) -> new Link(row.getString(1), row.getString(2)));
        List<Event> events = jdbc.query("select code, name, description from notification_event_definitions where active order by code",
                (row, i) -> new Event(row.getString(1), row.getString(2), row.getString(3)));
        List<Link> calls = new ArrayList<>();
        List<String> jobs = new ArrayList<>();
        for (String name : context.getBeanDefinitionNames()) {
            Class<?> type = context.getType(name);
            if (type == null) continue;
            type = ClassUtils.getUserClass(type);
            if (!type.getName().startsWith("com.eqms.service.")) continue;
            for (Method method : type.getDeclaredMethods()) {
                if (method.isAnnotationPresent(Scheduled.class)) jobs.add(type.getSimpleName() + "." + method.getName());
            }
            for (Constructor<?> constructor : type.getDeclaredConstructors()) {
                for (Class<?> used : constructor.getParameterTypes()) {
                    if (used.getName().startsWith("com.eqms.service.")) calls.add(new Link(type.getSimpleName(), used.getSimpleName()));
                }
            }
        }
        List<Step> steps = catalog.entries().stream().map(e -> new Step(e.objectType(), e.actionCode(), e.statuses())).toList();
        return new Facts(tables, links, calls, events, jobs.stream().sorted().toList(), steps);
    }

    static String overview(Facts facts) {
        StringBuilder text = new StringBuilder("# Modules and how they are connected (every module also uses Users, Security & Authorization and Audit Trail)\n");
        connections(facts).forEach((module, others) -> text.append(module).append(": ")
                .append(others.isEmpty() ? "stands alone" : "connected with " + String.join(", ", others)).append('\n'));
        return text.toString();
    }

    static String module(Facts facts, String asked) {
        String module = connections(facts).keySet().stream().filter(m -> m.equalsIgnoreCase(asked.strip())).findFirst().orElse(null);
        if (module == null) return overview(facts);
        StringBuilder text = new StringBuilder("# ").append(module).append('\n');
        text.append("connected with: ").append(String.join(", ", connections(facts).get(module))).append('\n');

        section(text, "Kinds of data it keeps", List.of(facts.tables().stream().filter(t -> shown(t) && moduleOf(t).equals(module))
                .map(AssistantSystemMap::words).collect(Collectors.joining(", "))));

        Map<String, TreeSet<String>> out = new TreeMap<>();
        Map<String, TreeSet<String>> in = new TreeMap<>();
        for (Link link : facts.links()) {
            if (!shown(link.from()) || !shown(link.to())) continue;
            String from = moduleOf(link.from());
            String to = moduleOf(link.to());
            if (from.equals(to) || to.equals("Users")) continue;
            if (from.equals(module)) out.computeIfAbsent(words(link.to()) + " (" + to + ")", k -> new TreeSet<>()).add(words(link.from()));
            if (to.equals(module)) in.computeIfAbsent(from, k -> new TreeSet<>()).add(words(link.from()));
        }
        List<String> links = new ArrayList<>(out.entrySet().stream().map(e -> e.getKey() + " <- " + String.join(", ", e.getValue())).toList());
        in.forEach((from, records) -> links.add("linked from: " + records.stream().map(r -> r + " (" + from + ")").collect(Collectors.joining(", "))));
        section(text, "Links to and from other modules (target <- the records that point at it)", links);

        List<String> calls = new ArrayList<>();
        TreeSet<String> calling = called(facts, module, true);
        TreeSet<String> callers = called(facts, module, false);
        if (!calling.isEmpty()) calls.add("calls: " + String.join(", ", calling));
        if (!callers.isEmpty()) calls.add("is called by: " + String.join(", ", callers));
        section(text, "What it triggers in other modules", calls);

        Map<String, Map<String, List<String>>> lifecycle = new TreeMap<>();
        facts.steps().stream().filter(s -> moduleOf(s.record().toLowerCase(Locale.ROOT)).equals(module)).forEach(s -> lifecycle
                .computeIfAbsent(words(s.record().toLowerCase(Locale.ROOT)), k -> new LinkedHashMap<>())
                .computeIfAbsent(String.join(", ", s.statuses()), k -> new ArrayList<>()).add(words(s.action().toLowerCase(Locale.ROOT))));
        List<String> steps = new ArrayList<>();
        lifecycle.forEach((record, statuses) -> statuses.forEach((status, actions) -> steps.add(record + ": " + status + ": " + String.join(", ", actions))));
        section(text, "Lifecycle (record: status: what can be done)", steps);

        section(text, "Notices it can send", facts.events().stream().filter(e -> moduleOf(e.code().replace('.', '_')).equals(module))
                .map(e -> e.name() + (e.description() == null ? "" : ": " + firstSentence(e.description()))).toList());

        section(text, "Done by the system on a schedule", facts.jobs().stream()
                .filter(j -> moduleOf(snake(j.substring(0, j.indexOf('.')))).equals(module) && !PLUMBING.matcher(j.substring(j.indexOf('.') + 1)).matches())
                .map(j -> spaced(j.substring(0, j.indexOf('.')).replaceFirst("(Scheduler|Service|Worker)$", "")) + ": " + spaced(j.substring(j.indexOf('.') + 1)))
                .toList());
        return text.toString();
    }

    /** The modules that have data, a lifecycle or a notice, with the modules each is connected with by a link or a call. */
    private static Map<String, TreeSet<String>> connections(Facts facts) {
        Map<String, TreeSet<String>> connections = new TreeMap<>();
        facts.tables().stream().filter(AssistantSystemMap::shown).forEach(t -> connections.computeIfAbsent(moduleOf(t), k -> new TreeSet<>()));
        facts.steps().forEach(s -> connections.computeIfAbsent(moduleOf(s.record().toLowerCase(Locale.ROOT)), k -> new TreeSet<>()));
        List<Link> pairs = new ArrayList<>();
        facts.links().stream().filter(l -> shown(l.from()) && shown(l.to())).forEach(l -> pairs.add(new Link(moduleOf(l.from()), moduleOf(l.to()))));
        facts.calls().forEach(c -> pairs.add(new Link(moduleOf(snake(c.from())), moduleOf(snake(c.to())))));
        for (Link pair : pairs) {
            if (pair.from().equals(pair.to())) continue;
            if (!EVERYWHERE.contains(pair.to())) connections.computeIfAbsent(pair.from(), k -> new TreeSet<>()).add(pair.to());
            if (!EVERYWHERE.contains(pair.from())) connections.computeIfAbsent(pair.to(), k -> new TreeSet<>()).add(pair.from());
        }
        return connections;
    }

    /** The modules whose services this module calls (outward), or that call it. */
    private static TreeSet<String> called(Facts facts, String module, boolean outward) {
        TreeSet<String> others = new TreeSet<>();
        for (Link call : facts.calls()) {
            String from = moduleOf(snake(call.from()));
            String to = moduleOf(snake(call.to()));
            String own = outward ? from : to;
            String other = outward ? to : from;
            if (own.equals(module) && !other.equals(module) && !EVERYWHERE.contains(other) && !other.equals(OTHER)) others.add(other);
        }
        return others;
    }

    private static void section(StringBuilder text, String title, List<String> lines) {
        if (lines.isEmpty() || lines.stream().allMatch(String::isBlank)) return;
        text.append("## ").append(title).append('\n');
        lines.forEach(line -> text.append("- ").append(line).append('\n'));
    }

    /** Enough to know when a notice goes out; the whole map of a module has to fit one reading. */
    private static String firstSentence(String text) {
        int end = text.indexOf(". ");
        String first = end < 0 ? text : text.substring(0, end + 1);
        return first.length() <= 110 ? first : first.substring(0, 110) + "…";
    }

    /** Tables that are only technical or left over from a test are not part of the map. */
    private static boolean shown(String table) {
        return !table.startsWith("zz_") && !table.startsWith("flyway_") && !table.startsWith("pg_");
    }

    private static String moduleOf(String name) {
        return MODULES.entrySet().stream().filter(m -> m.getValue().matcher(name).lookingAt()).map(Map.Entry::getKey).findFirst().orElse(OTHER);
    }

    private static void module(String name, String prefixes) {
        MODULES.put(name, Pattern.compile(prefixes));
    }

    private static String words(String snake) {
        return snake.replace('_', ' ');
    }

    private static String snake(String camel) {
        return camel.replaceAll("(?<=[a-z0-9])(?=[A-Z])", "_").toLowerCase(Locale.ROOT);
    }

    private static String spaced(String camel) {
        return Arrays.stream(camel.split("(?<=[a-z0-9])(?=[A-Z])")).map(w -> w.toLowerCase(Locale.ROOT)).collect(Collectors.joining(" "));
    }
}
