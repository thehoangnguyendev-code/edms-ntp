package com.eqms.service.assistant;

import com.eqms.service.ControlledCopyService;
import com.eqms.service.DocumentService;
import com.eqms.service.ResourceCapabilityService;
import com.eqms.service.RevisionService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the record open on the person's screen says: its state, the people named on it and, for each action, whether this person may do it now and why not.
 * It is read through the same services as the screen, so a record the person may not see is refused. Only the listed fields are given; no identifier,
 * e-mail address or signature leaves with them.
 */
@Component
public class AssistantRecords {
    private static final List<String> FIELDS = List.of("documentNumber", "controlledCopyNumber", "documentName", "name", "revisionNumber", "status",
            "author", "owner", "submittedBy", "publishedBy", "requestedBy", "recipientName", "currentStage", "location", "reviewRequirement",
            "effectiveDate", "validUntil", "expiryDate", "trainingPlannedDate", "trainingPeriodEndDate");
    private static final List<String> PEOPLE = List.of("coAuthors", "reviewers", "approvers");
    private static final List<String> PERSON_FIELDS = List.of("fullName", "username", "sequenceOrder", "actionStatus", "actedAt");

    private record Kind(Pattern address, String type, String words) {}

    private static final String ID = "([0-9A-Za-z]{12}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})";
    private static final List<Kind> KINDS = List.of(
            new Kind(Pattern.compile("^/documents/revisions/(?:(?:review|approval|training|edit)/)?" + ID + "(?:/publishing)?/?$"), "DOCUMENT_REVISION", "Revision"),
            new Kind(Pattern.compile("^/documents/controlled-copies/" + ID + "(?:/destroy)?/?$"), "CONTROLLED_COPY", "Controlled Copy"),
            new Kind(Pattern.compile("^/documents/" + ID + "/?$"), "DOCUMENT_MASTER", "Document"));

    private final RevisionService revisions;
    private final DocumentService documents;
    private final ControlledCopyService copies;
    private final ResourceCapabilityService capabilities;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public AssistantRecords(RevisionService revisions, DocumentService documents, ControlledCopyService copies, ResourceCapabilityService capabilities,
                            JdbcTemplate jdbc, ObjectMapper mapper) {
        this.revisions = revisions;
        this.documents = documents;
        this.copies = copies;
        this.capabilities = capabilities;
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** The block given to the AI service for the record at this address of the application, or empty when the address is not a record. */
    public Optional<String> describe(String address) {
        if (address == null) return Optional.empty();
        for (Kind kind : KINDS) {
            Matcher match = kind.address().matcher(address);
            if (!match.matches()) continue;
            UUID id = idOf(match.group(1));
            if (id == null) return Optional.empty();
            // the read refuses a record the person may not see
            Object record = switch (kind.type()) {
                case "DOCUMENT_REVISION" -> revisions.getRevisionForSnapshot(id);
                case "CONTROLLED_COPY" -> copies.getControlledCopyResolvedDetailForSnapshot(id);
                default -> documents.getDocumentDetailForSnapshot(id);
            };
            StringBuilder text = new StringBuilder("<<RECORD " + kind.words() + ">>\n");
            JsonNode fields = mapper.valueToTree(record);
            for (String name : FIELDS) {
                String value = value(fields.get(name));
                if (!value.isEmpty()) text.append(name).append(": ").append(value).append('\n');
            }
            for (String group : PEOPLE) {
                JsonNode people = fields.get(group);
                if (people == null || people.isNull()) continue;
                // said outright: an empty place is often why nobody can act
                if (people.isEmpty()) {
                    text.append(group).append(": nobody is named\n");
                    continue;
                }
                text.append(group).append(":\n");
                people.forEach(person -> {
                    text.append('-');
                    for (String name : PERSON_FIELDS) {
                        String value = value(person.get(name));
                        if (!value.isEmpty()) text.append(' ').append(name).append('=').append(value).append(';');
                    }
                    text.append('\n');
                });
            }
            text.append("What this person may do with it now:\n");
            capabilities.getCapabilities(kind.type(), id.toString()).actions().forEach((action, decision) -> {
                text.append("- ").append(action).append(": ").append(decision.allowed() ? "allowed" : "not allowed");
                if (!decision.allowed() && decision.reasonMessage() != null) text.append(" (").append(clean(decision.reasonMessage())).append(')');
                text.append('\n');
            });
            return Optional.of(text.append("<<END OF RECORD>>").toString());
        }
        return Optional.empty();
    }

    /** The address holds the public identifier of the record, or the record identifier of an older link. */
    private UUID idOf(String written) {
        if (written.length() == 36) return UUID.fromString(written);
        return jdbc.query("SELECT record_id FROM public_url_identifiers WHERE public_id=?", (rs, row) -> rs.getObject(1, UUID.class), written)
                .stream().findFirst().orElse(null);
    }

    private static String value(JsonNode node) {
        return node == null || node.isNull() || node.isContainerNode() ? "" : clean(node.asText());
    }

    /** One line, and nothing in it can close or open a block. */
    private static String clean(String value) {
        return value.replaceAll("\\s+", " ").replace("<<", "< <").strip();
    }
}
