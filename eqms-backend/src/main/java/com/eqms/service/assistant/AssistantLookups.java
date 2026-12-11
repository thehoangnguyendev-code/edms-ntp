package com.eqms.service.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The data the assistant may read to answer a question: a fixed list of the reading requests the screens use. Each is sent to the application itself with
 * the session of the person who asks, so what the person may not open on a screen is refused here by the same code. Only GET, only these paths, only these
 * parameters; secrets, addresses of files and contact details are taken out of the reply, and identifiers are replaced by references that mean something
 * only inside the question.
 */
@Component
public class AssistantLookups {
    static final int MAX_PER_QUESTION = 9;
    private static final int PAGE = 20;
    private static final int MAX_PAGE = 50;
    private static final int MAX_ITEMS = 30;
    private static final int MAX_STRING = 300;
    private static final int MAX_BLOCK = 12000;
    private static final Duration TIMEOUT = Duration.ofSeconds(15);

    /**
     * path: with {name} for what names one record. params: the query parameters that may be given; "limit" or "size" is the page size.
     * administrative: a handler behind the administrative network restriction.
     */
    public record Lookup(String name, String path, List<String> params, boolean administrative, String label, String about) {}

    public record Request(String name, Map<String, String> params) {}

    private static final String LIST = "search page limit";

    public static final List<Lookup> CATALOG = List.of(
            // Document Control
            lookup("documents", "/documents", LIST + " status documentType businessUnit department author relatedDocument createdFrom createdTo", "All Documents", "documents; status Draft, Active, Obsoleted, Closed - Cancelled"),
            lookup("revisions", "/revisions", LIST + " status documentType businessUnit department author createdFrom createdTo", "All Revisions", "revisions of documents with their status"),
            lookup("document-distribution", "/documents/{document}/distribution", "", "Distribution", "who a document is distributed to"),
            lookup("document-periodic-reviews", "/documents/{document}/periodic-reviews", "", "Periodic Review", "periodic reviews of a document"),
            lookup("document-types", "/documents/administration/document-types", "", "Document Types", "document types and their settings"),
            lookup("controlled-copies", "/controlled-copies", LIST + " status", "All Controlled Copies", "controlled copies"),
            lookup("controlled-copy", "/controlled-copies/{copy}", "", "Controlled Copy", "one controlled copy"),
            lookup("uncontrolled-copies", "/uncontrolled-copies", LIST + " status", "All Uncontrolled Copies", "uncontrolled copies"),
            lookup("executed-records", "/executed-records", LIST, "Executed Records", "scanned paper records"),
            lookup("online-records", "/online-records", LIST + " status", "Online Records", "records filled in online"),
            // Training Management
            lookup("training-activities", "/training/activities", LIST + " status departmentId year documentNumber overdue", "Training Activities", "trainings with status, dates, trainer, department"),
            lookup("training-activity", "/training/activities/{activity}/overview", "", "Training Activity", "one training"),
            lookup("training-participants", "/training/activities/{activity}/participants", "", "Participants", "the people of a training with attendance and results"),
            lookup("training-records", "/training/records", LIST + " documentNumber", "Training Records", "who has been trained on what"),
            lookup("my-training", "/training/me/records", "", "My Training Records", "the training records of the person asking"),
            lookup("my-training-tasks", "/training/me/tasks", "", "My Training Tasks", "what the person asking has to do in training"),
            lookup("training-compliance", "/training/compliance/summary", "departmentId", "Training Compliance", "training compliance figures"),
            lookup("training-matrices", "/training/matrices", LIST, "Training Matrix", "which documents each job needs training on"),
            lookup("training-requirements", "/training/requirements", LIST, "Training Requirements", "training requirements"),
            lookup("job-assignments", "/training/job-assignments", "search page size", "Job Assignments", "which job roles each person has"),
            // Reports, notifications, audit, dashboard
            lookup("report-types", "/reports/catalog", "", "Report Library", "the reports that exist"),
            lookup("report-runs", "/reports/runs", LIST, "Report History", "reports that were run"),
            lookup("notifications", "/notifications", LIST + " module status priority", "Notifications", "the notifications of the person asking"),
            lookup("audit-trail", "/audit-trail", LIST + " module action user severity documentNumber entityId status eSignatureOnly dateFrom dateTo", "Audit Trail", "who did what and when; dates yyyy-MM-dd"),
            lookup("my-tasks", "/dashboard/my-tasks", "", "My Tasks", "what is waiting for the person asking"),
            lookup("dashboard-summary", "/dashboard/summary", "", "Dashboard", "counts of the dashboard"),
            lookup("backup-monitoring", "/backup-monitoring/overview", "", "Backup Overview", "state of the backups"),
            // details, search and settings of every module
            lookup("system-map", "/assistant/system-map", "module", "System map", "how one module works and hangs together with the others: its kinds of data, links to other modules, what it triggers, lifecycle, notices and scheduled work (module = a name from the list of modules; use it for questions about how something works or what happens next)"),
            lookup("search", "/search/global", "q", "Search", "find records and pages in every module by number or name (q is required); start here when you only know a name or number"),
            lookup("document", "/documents/{document}", "", "Document", "one document with its people and settings"),
            lookup("document-revisions", "/documents/{document}/revisions", "", "Revisions", "the revisions of a document"),
            lookup("document-signatures", "/documents/{document}/signatures", "", "Signatures", "who signed a document"),
            lookup("document-history", "/documents/{document}/audit-trail", "", "Audit Trail", "the history of a document"),
            lookup("revision", "/revisions/{revision}", "", "Revision", "one revision: status, reviewers, approvers"),
            lookup("revision-signatures", "/revisions/{revision}/signatures", "", "Signatures", "who signed a revision"),
            lookup("knowledge-base", "/documents/knowledge-portal/documents", LIST, "Knowledge Base", "documents of the Knowledge Base"),
            lookup("controlled-copy-batches", "/controlled-copies/batches", LIST + " status", "Controlled Copy Batches", "batches of controlled copies"),
            lookup("controlled-copy-batch", "/controlled-copies/batches/{batch}/detail", "", "Controlled Copy Batch", "one batch and its copies"),
            lookup("controlled-copy-recalls", "/controlled-copies/recall-batches", "", "Recall Batches", "recalls of controlled copies"),
            lookup("uncontrolled-copy", "/uncontrolled-copies/{copy}/detail", "", "Uncontrolled Copy", "one uncontrolled copy"),
            lookup("executed-record", "/executed-records/{record}", "", "Executed Record", "one scanned record"),
            lookup("online-record", "/online-records/{record}", "", "Online Record", "one online record"),
            admin("controlled-copy-policy", "/documents/administration/controlled-copies-policy", "", "Controlled Copies Policy", "the rules of controlled copies"),
            admin("uncontrolled-copy-policy", "/documents/administration/uncontrolled-copies-policy", "", "Uncontrolled Copies Policy", "the rules of uncontrolled copies"),
            lookup("training-detail", "/training/activities/{activity}", "", "Training Activity", "everything about one training"),
            lookup("training-approvals", "/training/me/approvals", "", "My Approvals", "trainings waiting for the person asking to approve"),
            lookup("training-department", "/training/me/department", "", "Department Training", "training of the department of the person asking"),
            lookup("job-roles", "/training/job-roles", LIST, "Job Roles", "job roles"),
            lookup("job-role", "/training/job-roles/{role}", "", "Job Role", "one job role"),
            lookup("training-matrix", "/training/matrices/{matrix}", "", "Training Matrix", "one training matrix"),
            lookup("training-positions", "/training/positions/page", LIST, "Positions", "positions and their training"),
            lookup("person-positions", "/training/person-positions", LIST, "Person Positions", "which position each person holds"),
            lookup("training-compliance-coverage", "/training/compliance/coverage", "", "Training Coverage", "which documents the people are trained on"),
            lookup("planned-trainings", "/training/compliance/planned-trainings", "topicName documentNumber", "Planned Trainings", "trainings planned for one topic or one document (give one of them)"),
            lookup("training-assessments", "/training/assessments", LIST, "Assessments", "the assessment library"),
            lookup("training-vendors", "/training/vendors", LIST, "Training Vendors", "external training vendors"),
            lookup("personnel-reviews", "/training/personnel-reviews", LIST, "Personnel Reviews", "reviews of people before they work alone"),
            lookup("document-impact", "/training/document-impact-assessments", LIST, "Training Impact", "training impact of document changes"),
            lookup("mandatory-topics", "/training/mandatory-topics", "", "Mandatory Topics", "mandatory training topics"),
            lookup("training-notices", "/training/notifications/log", LIST, "Training Notifications", "training messages that were sent"),
            lookup("training-suspensions", "/training/compliance/suspensions", LIST, "Suspensions", "people suspended from a task for training"),
            lookup("report-run", "/reports/runs/{run}", "", "Report Run", "one report run"),
            lookup("report-schedules", "/reports/schedules/search", "search page", "Report Schedules", "scheduled reports"),
            lookup("report-templates", "/reports/templates", LIST, "Report Templates", "report templates"),
            lookup("audit-event", "/audit-trail/{event}", "", "Audit Trail", "one audit entry with old and new values"),
            lookup("audit-reviews", "/audit-trail/reviews/paged", LIST + " status", "Audit Trail Review", "audit trail review campaigns"),
            lookup("audit-review", "/audit-trail/reviews/{review}", "", "Audit Trail Review", "one audit trail review"),
            lookup("audit-review-items", "/audit-trail/reviews/{review}/items/paged", LIST, "Audit Trail Review", "the entries of one audit trail review"),
            admin("access-review", "/security/access-reviews/{review}", "", "Access Review", "one access review campaign"),
            admin("access-review-items", "/security/access-reviews/{review}/items/paged", LIST, "Access Review", "the lines of one access review"),
            admin("access-profile-people", "/security/access-profiles/{profile}/users/paged", LIST, "Assigned Users", "who holds one Access Profile"),
            admin("effective-policies", "/security/workflow-action-policies/effective", "moduleKey workflowKey objectType actionCode fromStatus", "Workflow Authorization", "the policy that applies to one action (all of moduleKey, workflowKey, objectType, actionCode, fromStatus are required; copy the values from workflow-policies)"),
            lookup("separation-rules", "/authorization/separation-rules", "", "Same Record Rules", "which two jobs one person may not do on a record"),
            admin("sod-scans", "/security/sod-constraints/violations/history", "page limit", "SoD Violation Review", "earlier SoD scans"),
            admin("knowledge-shares", "/security/knowledge-shares", LIST, "Knowledge Shares", "who shared which documents with whom"),
            lookup("logged-in-users", "/settings/users/sessions", LIST, "Logged in Users", "who is signed in"),
            lookup("security-configuration", "/configurations/security", "", "Security Configuration", "password, session and sign-in rules"),
            admin("system-settings", "/settings/system", "", "Configuration", "settings of the system"),
            admin("electronic-signature-settings", "/settings/electronic-signature", "", "Electronic Signature", "electronic signature settings"),
            admin("email-templates", "/settings/email-templates", LIST, "E-mail Templates", "e-mail templates"),
            admin("notification-policies", "/notification-policies", LIST, "Notification Policies", "which events notify whom"),
            admin("announcements", "/settings/announcements", LIST, "Announcements", "announcements"),
            lookup("object-numbering", "/object-numbering", "", "Object Numbering", "how record numbers are made"),
            lookup("retention-policies", "/settings/dictionaries/retention-policies", "", "Retention Policies", "retention policies"),
            lookup("storage-locations", "/settings/dictionaries/storage-locations", "", "Storage Locations", "storage locations"),
            admin("storage-usage", "/settings/storage-usage", "", "Storage Usage", "how much storage is used"),
            lookup("backup-reports", "/backup-monitoring/reports", LIST, "Backup History", "backup reports"),
            lookup("restore-records", "/backup-monitoring/restore-records", LIST, "Restore Records", "restores that were done"),
            lookup("recent-activity", "/dashboard/recent-activity", "", "Dashboard", "what happened lately"),
            // Users and settings
            lookup("users", "/settings/users", LIST + " role status businessUnit department position", "User Management", "user accounts with their Access Profiles and status"),
            lookup("user", "/settings/users/{user}", "", "User Profile", "one user"),
            lookup("user-permissions", "/settings/users/{user}/permissions", "", "User Permissions", "the permissions one person holds"),
            lookup("user-authorization", "/settings/users/{user}/authorization-summary", "", "User Authorization", "Access Profiles and access of one person"),
            lookup("time-limited-users", "/settings/users/time-limited-grants", LIST + " status", "Time-Limited User", "accounts with a start and an end"),
            lookup("business-units", "/settings/dictionaries/business-units", "", "Business Units", "business units"),
            lookup("departments", "/settings/dictionaries/departments", "", "Departments", "departments"),
            lookup("positions", "/settings/dictionaries/positions", "", "Positions", "positions"),
            // Security and Authorization
            admin("access-profiles", "/security/access-profiles", "search page size type status", "Access Profiles", "Access Profiles with their number of people"),
            admin("access-profile", "/security/access-profiles/{profile}", "", "Access Profile", "one Access Profile: permissions, sets, people"),
            admin("permission-sets", "/security/permission-sets/paged", LIST, "Shared Permission Sets", "Shared Permission Sets"),
            lookup("permission-set-permissions", "/security/permission-sets/{set}/permissions", "", "Permission Set", "the permissions of one set"),
            lookup("permissions", "/security/permissions/catalog/paged", LIST + " module", "Permissions", "every permission of the system with its description"),
            lookup("access-explorer", "/security/access-explorer/permissions", "search module held page size", "Access Explorer", "permissions and how many people hold each"),
            lookup("permission-holders", "/security/access-explorer/holders", "code search page size activeOnly", "Permission Holders", "who holds one permission (code is required) and through which Access Profile"),
            admin("sod-rules", "/security/sod-constraints", "", "Segregation of Duties", "Permission Conflict Rules"),
            admin("sod-violations", "/security/sod-constraints/violations", "", "SoD Violation Review", "who holds conflicting permissions"),
            admin("workflow-policies", "/security/workflow-action-policies/paged", LIST + " workflow action fromStatus active", "Workflow Authorization", "which permission, actor and status each action asks for"),
            lookup("workflow-roles", "/security/workflow-roles", "", "Workflow Roles", "workflow roles"),
            admin("access-reviews", "/security/access-reviews/paged", LIST + " status", "Access Review", "access review campaigns"));

    private static final Map<String, Lookup> BY_NAME = byName();

    private static final Pattern LINE = Pattern.compile("^LOOKUP\\s*:\\s*([a-z-]+)(.*)$");
    private static final Pattern PARAM = Pattern.compile("([A-Za-z]+)\\s*=\\s*(?:\"([^\"]*)\"|(\\S+))");
    private static final Pattern PATH_PARAM = Pattern.compile("\\{([a-z]+)}");
    private static final Pattern PLAIN = Pattern.compile("(?!\\.+$)[A-Za-z0-9._-]{1,64}");
    private static final Pattern UUID = Pattern.compile("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    /** Fields that are never sent: secrets, addresses of files and of storage, pictures, and the private details of people. */
    private static final Pattern HIDDEN = Pattern.compile("(?i).*(password|secret|token|hash|checksum|salt|cipher|credential|apikey|privatekey|accesskey|storagekey|objectkey|"
            + "bucket|filepath|storagepath|avatar|photo|thumbnail|signatureimage|specimen|phone|address|birth|nationalid|identitynumber|personalemail|ipaddress|useragent|gender|nationality|marital|keyhint|jwt|signingkey|webhook|endpoint|smtphost).*|(?i).*url$");

    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();

    public AssistantLookups(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    private static Lookup lookup(String name, String path, String params, String label, String about) {
        return new Lookup(name, path, params.isBlank() ? List.of() : List.of(params.split(" ")), false, label, about);
    }

    private static Lookup admin(String name, String path, String params, String label, String about) {
        Lookup lookup = lookup(name, path, params, label, about);
        return new Lookup(lookup.name(), lookup.path(), lookup.params(), true, label, about);
    }

    private static Map<String, Lookup> byName() {
        Map<String, Lookup> map = new LinkedHashMap<>();
        CATALOG.forEach(lookup -> map.put(lookup.name(), lookup));
        return map;
    }

    /** What the reply of the AI service asks to read; empty when it is an answer: a request is a reply that starts with a LOOKUP line. */
    public static List<Request> requests(String reply) {
        List<Request> requests = new ArrayList<>();
        if (reply == null || !reply.stripLeading().startsWith("LOOKUP")) return requests;
        for (String line : reply.strip().lines().toList()) {
            Matcher found = LINE.matcher(line.strip());
            if (!found.matches()) continue;
            Map<String, String> params = new TreeMap<>();
            Matcher param = PARAM.matcher(found.group(2));
            while (param.find()) params.put(param.group(1), param.group(2) != null ? param.group(2) : param.group(3));
            requests.add(new Request(found.group(1), params));
        }
        return requests;
    }

    /** What the AI service is told it may ask for. */
    public static String catalogue() {
        StringBuilder text = new StringBuilder();
        for (Lookup lookup : CATALOG) {
            List<String> params = new ArrayList<>();
            Matcher path = PATH_PARAM.matcher(lookup.path());
            while (path.find()) params.add(path.group(1) + "=ref (required)");
            params.addAll(lookup.params());
            text.append(lookup.name()).append(params.isEmpty() ? "" : " [" + String.join(", ", params) + "]").append(": ").append(lookup.about()).append('\n');
        }
        return text.toString();
    }

    /**
     * base: the address of the application as it reaches itself. headers: those that carry the session of the person. restricted: the administrative
     * network restriction is on, and what is behind it is not read here.
     */
    public Session session(String base, Map<String, String> headers, boolean restricted) {
        return new Session(base, headers, restricted);
    }

    /** The reading for one question. */
    public final class Session {
        private final String base;
        private final Map<String, String> headers;
        private final boolean restricted;
        private final Map<String, String> refs = new LinkedHashMap<>();
        private final Map<String, String> ids = new LinkedHashMap<>();
        private final Set<String> read = new LinkedHashSet<>();
        private int count;

        private Session(String base, Map<String, String> headers, boolean restricted) {
            this.base = base;
            this.headers = headers;
            this.restricted = restricted;
        }

        /** The screens of what was read. */
        public List<String> read() {
            return read.stream().map(AssistantLookups::label).toList();
        }

        public String run(Request request) {
            Lookup lookup = BY_NAME.get(request.name());
            if (lookup == null) return notRun(request.name(), "there is no such lookup");
            if (++count > MAX_PER_QUESTION) return notRun(lookup.name(), "enough was read for one question");
            if (lookup.administrative() && restricted) return notRun(lookup.name(), "the administrative network restriction is on, so the assistant does not read this screen");
            StringBuilder path = new StringBuilder();
            Matcher named = PATH_PARAM.matcher(lookup.path());
            while (named.find()) {
                String value = request.params().get(named.group(1));
                String id = value == null ? null : ids.getOrDefault(value, value);
                if (id == null || id.startsWith("ref") || !PLAIN.matcher(id).matches()) return notRun(lookup.name(), "it needs " + named.group(1) + "=<a ref from an earlier reply>");
                named.appendReplacement(path, Matcher.quoteReplacement(id));
            }
            named.appendTail(path);
            Map<String, String> query = new TreeMap<>();
            request.params().forEach((key, value) -> {
                if (lookup.params().contains(key) && value.length() <= 200) query.put(key, ids.getOrDefault(value, value));
            });
            for (String size : List.of("limit", "size")) {
                if (lookup.params().contains(size)) query.put(size, String.valueOf(Math.min(number(query.get(size)), MAX_PAGE)));
            }
            String address = base + path;
            if (!query.isEmpty()) {
                address += "?" + String.join("&", query.entrySet().stream().map(e -> e.getKey() + "=" + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8)).toList());
            }
            return fetch(lookup.name(), address);
        }

        private String fetch(String name, String address) {
            try {
                HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(address)).timeout(TIMEOUT).header("Accept", "application/json").GET();
                headers.forEach(request::header);
                HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() == 401 || response.statusCode() == 403) return block(name, "The person asking is not allowed to see this.");
                if (response.statusCode() == 404) return block(name, "Not found.");
                if (response.statusCode() != 200) return notRun(name, "the system did not accept the request (" + response.statusCode() + "): check the parameters it needs");
                JsonNode reply = mapper.readTree(response.body());
                read.add(name);
                // the map of the system is text written by the application about itself: nothing of it is to be cut or hidden
                if (name.equals("system-map")) return block(name, reply.path("map").asText());
                JsonNode data = reduce(reply);
                return block(name, data == null ? "Nothing." : mapper.writeValueAsString(data));
            } catch (IOException | IllegalArgumentException unreadable) {
                return notRun(name, "the system did not answer");
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return notRun(name, "the system did not answer");
            }
        }

        /** The reply without empty values and hidden fields, long texts and lists cut, identifiers as references. Null: nothing is left. */
        private JsonNode reduce(JsonNode node) {
            if (node == null || node.isNull()) return null;
            if (node.isObject()) {
                ObjectNode out = mapper.createObjectNode();
                node.properties().forEach(field -> {
                    if (HIDDEN.matcher(field.getKey()).matches()) return;
                    JsonNode value = reduce(field.getValue());
                    // "id": "..." is shown as "ref": "ref1": the only name the AI service has for the record
                    if (value != null) out.set(field.getKey().equals("id") && field.getValue().isTextual() && UUID.matcher(field.getValue().asText()).matches() ? "ref" : withRefs(field.getKey()), value);
                });
                return out.isEmpty() ? null : out;
            }
            if (node.isArray()) {
                ArrayNode out = mapper.createArrayNode();
                int shown = 0;
                for (JsonNode item : node) {
                    if (shown == MAX_ITEMS) {
                        out.add("(" + (node.size() - shown) + " more not shown)");
                        break;
                    }
                    JsonNode value = reduce(item);
                    if (value != null) out.add(value);
                    shown++;
                }
                return out.isEmpty() ? null : out;
            }
            if (!node.isTextual()) return node;
            String text = node.asText();
            if (text.isEmpty()) return null;
            text = withRefs(text);
            if (text.length() > MAX_STRING) text = text.substring(0, MAX_STRING) + "…";
            return mapper.getNodeFactory().textNode(text);
        }

        /** Every identifier in a text or a field name, as its reference. */
        private String withRefs(String text) {
            Matcher id = UUID.matcher(text);
            StringBuilder replaced = new StringBuilder();
            while (id.find()) id.appendReplacement(replaced, refOf(id.group()));
            id.appendTail(replaced);
            return replaced.toString();
        }

        private String refOf(String id) {
            return refs.computeIfAbsent(id, key -> {
                String ref = "ref" + (refs.size() + 1);
                ids.put(ref, key);
                return ref;
            });
        }
    }

    /** The name of the screen a lookup reads. */
    public static String label(String name) {
        Lookup lookup = BY_NAME.get(name);
        return lookup == null ? name : lookup.label();
    }

    private static int number(String value) {
        try {
            return value == null ? PAGE : Math.max(1, Integer.parseInt(value));
        } catch (NumberFormatException none) {
            return PAGE;
        }
    }

    private static String notRun(String name, String why) {
        return block(name.replaceAll("[^a-z-]", ""), "This lookup was not run: " + why + ".");
    }

    /** Data cannot open or close a block of its own. */
    private static String block(String name, String content) {
        String safe = content.replace("<<", "< <");
        if (safe.length() > MAX_BLOCK) safe = safe.substring(0, MAX_BLOCK) + "… (more not shown: ask for a narrower search)";
        return "<<DATA " + name + ">>\n" + safe + "\n<<END OF DATA>>";
    }
}
