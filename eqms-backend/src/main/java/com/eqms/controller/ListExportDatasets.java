package com.eqms.controller;

import com.eqms.controller.training.*;
import com.eqms.service.export.TableExcelWriter;
import com.eqms.util.DateTimeFormatUtils;
import com.eqms.util.DisplayLabels;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.BiFunction;
import java.util.regex.Pattern;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

/**
 * The lists whose Export button writes what the screen lists. Every page is read through the same handler the screen calls,
 * so the filters, the data scope and the permission checks of the file are those of the list.
 */
@Component
class ListExportDatasets {
    static final int PAGE_SIZE = 100; // several services cap a page at 100
    private static final Pattern INSTANT = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}:\\d{2})");
    private static final Pattern DAY = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    /** A column of the file: its heading and the field of the list row it is read from. */
    record Column(String header, String field) {}

    /** @param paged false when one call returns the whole list */
    record Dataset(String fileName, boolean paged, List<Column> columns,
                   BiFunction<Map<String, String>, Integer, Object> page) {}

    private final ObjectMapper json;
    private final Map<String, Dataset> datasets = new LinkedHashMap<>();

    ListExportDatasets(ObjectMapper json, UncontrolledCopyController uncontrolled, ExecutedRecordController executed,
            OnlineRecordController online, TrainingActivityController activities, TrainingComplianceController compliance,
            TrainingFollowUpController followUp, SettingsUserController people, SodConstraintController sod,
            AccessReviewController accessReviews, TrainingPersonnelReviewController personnelReviews,
            TrainingAssessmentLibraryController assessments, TrainingJobAssignmentController jobAssignments,
            DocumentTypeAdminController documentTypes, SettingsDictionaryController dictionaries) {
        this.json = json;

        paged("uncontrolled-copies", "Uncontrolled_Copies",
                "Uncontrolled Copy Number=uncontrolledCopyNumber|Document Number=documentNumber|Document Title=documentTitle|Revision=revisionNumber|Recipient=recipientName|Requested By=requestedByName|Requested At=requestedAt|Distributed By=distributedByName|Distributed At=distributedAt|Downloads=downloadCount|Status=status|Closed Because=closeReason|Valid Until=validUntil",
                (q, page) -> uncontrolled.list(page, PAGE_SIZE, q.get("search"), q.get("status"), q.get("documentId"),
                        q.get("createdFrom"), q.get("createdTo"), q.get("validFrom"), q.get("validTo"),
                        q.get("distributedFrom"), q.get("distributedTo"), sortBy(q, "created"), direction(q, "desc")));
        paged("executed-records", "Scanned_Records",
                "Record Number=recordNumber|Document Number=formDocumentNumber|Document Name=formDocumentTitle|Controlled Copy Number=sourceControlledCopyNumber|Recipient=filledByName|Received Date=filledAt|Recorded Date=createdAt",
                (q, page) -> executed.list(page, PAGE_SIZE, q.get("search"), q.get("formDocumentId"), q.get("controlledCopyId"),
                        q.get("filledFrom"), q.get("filledTo"), q.get("recordedFrom"), q.get("recordedTo"), sortBy(q, "created"), direction(q, "desc")));
        paged("online-records", "Online_Records",
                "Record Number=recordNo|Record Name=name|Status=status|Document Number=documentNumber|Document Name=documentName|Revision Number=revisionNumber|Document Type=documentType|Department=department|Approver=approverName|Content Version=versionNo|Last Approved=updatedAt|Last Updated By=lastUpdatedBy|Last Updated On=lastUpdatedOn",
                (q, page) -> online.list(page, PAGE_SIZE, q.get("search"), q.get("status"), q.get("myRole"), q.get("usage"), flag(q, "waitingForMe"),
                        uuid(q, "documentTypeId"), uuid(q, "departmentId"), day(q, "approvedFrom"), day(q, "approvedTo"), q.get("sortBy"), q.get("sortDirection")));
        paged("training-activities", "Training_Sessions",
                "Training Number=trainingNumber|Training Topic=topics|Trainer=trainers|Training Unit=trainingUnitName|Mode=methods|Scheduled From=scheduledFrom|Scheduled To=scheduledTo|Type=kind|Reason=kindReason|Status=status|Document=documentLabel|Department=departmentName|Sessions=sessionCount|People=participantCount|Attended=attendedCount|Qualified=passedCount|Due=dueDate|Opened By=createdByName|Created At=createdAt",
                (q, page) -> activities.list(q.get("search"), q.get("status"), q.get("kind"), uuid(q, "departmentId"), number(q, "year"),
                        q.get("documentNumber"), flag(q, "overdue"), q.get("method"), q.get("kindReason"), optionalFlag(q, "onPaper"),
                        q.get("scheduledFrom"), q.get("scheduledTo"), q.get("dueFrom"), q.get("dueTo"), q.get("createdFrom"), q.get("createdTo"),
                        flag(q, "waitingForMe"), q.get("unit"), sortBy(q, "createdAt"), direction(q, "desc"), page, PAGE_SIZE));
        paged("training-gaps", "Training_Gaps",
                "Employee ID=employeeCode|Full Name=fullName|Account Suspended=suspended|New Employee=isNew|Work Position=positionName|Training Code=code|Required Training=title|Annual=annualRequired|Last Trained=lastDone|Status=status",
                (q, page) -> compliance.coverage(uuid(q, "departmentId"), q.get("status"), flag(q, "newOnly"), q.get("search"), uuid(q, "rowId"),
                        q.get("sortBy"), q.get("sortDirection"), page, PAGE_SIZE));
        paged("training-suspensions", "Training_Work_Suspensions",
                "Employee ID=employeeCode|Full Name=fullName|Position=position|Training Number=trainingNumber|Training=topicText|Score=percent|Suspended At=raisedAt|Status=status|Cleared At=clearedAt|Cleared By=clearedByName|How It Ended=clearBasis|Reason=clearReason|Retraining Number=clearTrainingNumber",
                (q, page) -> followUp.suspensions(uuid(q, "departmentId"), q.get("status"), q.get("search"), q.get("sortBy"), q.get("sortDirection"), page, PAGE_SIZE));
        paged("time-limited-users", "Time_Limited_Users",
                "Employee ID=employeeCode|Full Name=fullName|Username=username|Email=email|Start Date=startAt|End Date=endAt|Status=status|Notify on Expiry=notifyEmailOnExpiry|Reason=reason|Created By=createdByName|Created At=createdAt|Cancelled By=cancelledByName|Cancelled At=cancelledAt",
                (q, page) -> people.getTimeLimitedGrants(page, PAGE_SIZE, q.get("search"), q.get("status"), sortBy(q, "createdAt"), direction(q, "desc"),
                        q.get("startDateFrom"), q.get("startDateTo"), q.get("endDateFrom"), q.get("endDateTo"), q.get("createdFrom"), q.get("createdTo")));
        paged("logged-in-users", "Logged_In_Users",
                "Employee ID=employeeCode|Full Name=fullName|Username=username|Email=email|Department=department|Position=position|Online=online|Last Login=lastLoginAt|Device=deviceName|IP Address=ipAddress|Session Started=createdAt|Last Activity=lastActivityAt",
                (q, page) -> people.getLoggedInSessions(page, PAGE_SIZE, q.get("search"), sortBy(q, "lastActivityAt"), direction(q, "desc"),
                        q.get("lastLoginFrom"), q.get("lastLoginTo"), q.get("sessionStartedFrom"), q.get("sessionStartedTo"), q.get("lastActivityFrom"), q.get("lastActivityTo")));
        add("sod-violations", new Dataset("SoD_Violations", false, columns(
                "Rule=constraintName|Severity=severity|Permission A=permissionCodeA|Permission B=permissionCodeB|Regulation Reference=regulationRef|Access Profiles With Both=violatingAccessProfiles|Users With Both=violatingUserCombinations"),
                // the scan that is on screen, as it was recorded
                (q, page) -> sod.getScanDetail(Objects.requireNonNull(uuid(q, "scanId"), "scanId"))));
        paged("access-review-items", "Access_Review_Items",
                "Employee ID=employeeCode|User Name=username|Full Name=fullName|Status=userStatus|Access Profiles=accessProfiles|Permissions=permissionCount|Last Sign-in=lastLoginAt|MFA=mfaState|Time-limited Until=timeLimitedUntil|SoD Conflicts=openSodViolations|Inactive=inactive|Decision=decision|Decision Note=decisionNote|Decided By=decidedByName|Decided At=decidedAt",
                (q, page) -> accessReviews.listItemsPaged(Objects.requireNonNull(uuid(q, "campaignId"), "campaignId"), page, PAGE_SIZE,
                        q.get("search"), q.get("userStatus"), q.get("decision"), sortBy(q, "username"), q.getOrDefault("sortDir", "asc")));
        paged("impact-assessments", "Document_Impact_Assessments",
                "Document Number=documentNumber|Document Name=documentName|Revision Number=revisionNumber|Training Number=trainingNumber|Department=departmentName|Training Status=activityStatus|Impact on the Matrix=impactStatus|Action Needed=nextAction|Assessment=outcome|Assessed By=assessedByName|Assessed At=assessedAt|Reason=assessmentReason",
                (q, page) -> followUp.documentImpactAssessments(uuid(q, "departmentId"), q.get("status"), q.get("activityStatus"), q.get("search"),
                        flag(q, "waitingForMe"), q.get("needs"), flag(q, "allDepartments"), q.get("sortBy"), q.get("sortDirection"), page, PAGE_SIZE));
        paged("personnel-reviews", "Training_Personnel_Reviews",
                "Employee ID=employeeCode|Full Name=fullName|Event=kind|Event Date=eventDate|Department=department|Status=status|Closer=closerName|Closed By=closedByName|Items To Do=openItems|Opened By=createdByName|Created At=createdAt",
                (q, page) -> personnelReviews.list(q.get("status"), q.get("kind"), q.get("search"), q.get("sortBy"), q.get("sortDirection"), page, PAGE_SIZE, q));
        paged("training-assessments", "Training_Tests",
                "Test Number=code|Test Revision=revisionNumber|Test Name=name|Type=kind|Items=itemCount|Total Score=maxScore|Status=status|Last Changed By=updatedByName|Last Changed On=updatedAt",
                (q, page) -> assessments.page(q.get("search"), q.get("status"), q.get("kind"), q.get("sortBy"), direction(q, "desc"), page, PAGE_SIZE, q));
        paged("job-descriptions", "Job_Descriptions",
                "Employee ID=employeeCode|Full Name=fullName|Work Position=positionName|Department=departmentName|Type=caseType|Issue No.=issueNo|Status=status|Effective Date=effectiveAt|Created On=createdAt",
                (q, page) -> jobAssignments.list(q.get("search"), q.get("status"), q.get("sortBy"), q.get("sortDirection"), page, PAGE_SIZE, q));
        paged("document-types", "Document_Types",
                "Document Type Name=name|Short Code=shortCode|Document Number Sequence=currentSequence|Review Cycle (Months)=periodicReviewCycleMonths|Description=description|Active=isActive|Modified Date=modifiedDate",
                (q, page) -> documentTypes.listDocumentTypesPage(q.get("search"), q.get("status"), q.get("modifiedFrom"), q.get("modifiedTo"),
                        page, PAGE_SIZE, sortBy(q, "name"), direction(q, "asc")));
        paged("document-sub-types", "Document_Sub_Types",
                "Sub-Type Name=name|Document Type=documentType|Description=description|Active=isActive|Modified Date=modifiedDate",
                (q, page) -> documentTypes.listDocumentSubTypesPage(q.get("search"), q.get("documentType"), q.get("status"), q.get("reviewRequirement"),
                        q.get("modifiedFrom"), q.get("modifiedTo"), page, PAGE_SIZE, sortBy(q, "name"), direction(q, "asc")));
        paged("departments", "Departments",
                "Department Name=name|Abbreviation=abbreviation|Business Unit=businessUnit|Primary Contact=primaryContactPhone|Department Head=departmentHeadName|Positions=positionCount|Description=description|Active=isActive|Modified Date=modifiedDate",
                (q, page) -> dictionaries.listDepartmentsPage(q.get("search"), q.get("businessUnit"), q.get("status"), q.get("modifiedFrom"), q.get("modifiedTo"),
                        page, PAGE_SIZE, sortBy(q, "name"), direction(q, "asc")));
        paged("positions", "Positions",
                "Position Name=name|Business Unit=businessUnit|Department=department|Employees=employeeCount|Description=description|Senior Management=seniorManagement|Active=isActive|Modified Date=modifiedDate",
                (q, page) -> dictionaries.listPositionsPage(q.get("search"), q.get("businessUnit"), q.get("department"), q.get("status"),
                        q.get("modifiedFrom"), q.get("modifiedTo"), page, PAGE_SIZE, sortBy(q, "name"), direction(q, "asc")));
        paged("business-units", "Business_Units",
                "Business Unit Name=name|Abbreviation=abbreviation|Head of Unit=headOfUnitName|Departments=departmentCount|Description=description|Active=isActive|Modified Date=modifiedDate",
                (q, page) -> dictionaries.listBusinessUnitsPage(q.get("search"), q.get("status"), q.get("modifiedFrom"), q.get("modifiedTo"),
                        page, PAGE_SIZE, sortBy(q, "name"), direction(q, "asc")));
    }

    Dataset find(String name) {
        return datasets.get(name);
    }

    Collection<Dataset> all() {
        return datasets.values();
    }

    void write(Dataset dataset, Map<String, String> query, TableExcelWriter writer) throws IOException {
        // the headings go first: asking for the column names alone stops here, before anything is read
        writer.headers(dataset.columns().stream().map(Column::header).toArray(String[]::new));
        String previous = null;
        for (int page = 1; ; page++) {
            JsonNode body = json.valueToTree(unwrap(dataset.page().apply(query, page)));
            JsonNode rows = body.isArray() ? body : body.has("results") ? body.get("results") : body.path("data");
            // an empty page ends the list; a list that ignores the page number would give the same page again
            if (rows.isEmpty() || rows.get(0).toString().equals(previous)) return;
            previous = rows.get(0).toString();
            for (JsonNode row : rows) writer.row(dataset.columns().stream().map(column -> value(row, column.field())).toArray());
            if (!dataset.paged()) return;
        }
    }

    private static Object unwrap(Object answer) {
        return answer instanceof ResponseEntity<?> entity ? entity.getBody() : answer;
    }

    /** A field of a list row as the file shows it: the server's label for a code, dd/MM/yyyy for a date, the names of a list. */
    static Object value(JsonNode row, String field) {
        JsonNode label = row.get(field + "Label");
        JsonNode node = label != null && !label.isNull() ? label : row.get(field);
        if (node == null || node.isNull()) return null;
        if (node.isBoolean()) return node.booleanValue() ? "Yes" : "No";
        // a count below zero means "all" on the screen; a decimal is written plainly (30, not 3E+1)
        if (node.isNumber() && "permissionCount".equals(field) && node.intValue() < 0) return "All";
        if (node.isBigDecimal()) return new java.math.BigDecimal(node.decimalValue().toPlainString());
        if (node.isNumber()) return node.numberValue();
        if (node.isArray()) {
            List<String> names = new ArrayList<>();
            for (JsonNode item : node) names.add(name(item));
            return String.join("; ", names);
        }
        String text = node.asText();
        // the training methods of a session arrive as codes joined by commas
        if ("methods".equals(field)) return Arrays.stream(text.split(",")).map(code -> DisplayLabels.status(code.trim())).collect(java.util.stream.Collectors.joining(", "));
        if (INSTANT.matcher(text).matches()) return DateTimeFormatUtils.formatDateTime(java.time.OffsetDateTime.parse(text).toInstant());
        if (DAY.matcher(text).matches()) return DateTimeFormatUtils.formatDate(LocalDate.parse(text));
        return DisplayLabels.isMachineValue(text) && CODE_FIELDS.contains(field) ? DisplayLabels.status(text) : text;
    }

    /** Fields that hold a code, written in words. Other text is data and stays as stored. */
    private static final Set<String> CODE_FIELDS = Set.of("status", "kind", "kindReason", "caseType", "outcome", "impactStatus", "nextAction",
            "activityStatus", "closeReason", "clearBasis", "mfaState", "userStatus", "decision", "severity");

    private static String name(JsonNode item) {
        if (!item.isObject()) return item.asText();
        for (String key : List.of("accessProfileName", "profileName", "fullName", "name", "username", "code")) {
            if (item.hasNonNull(key)) return item.get(key).asText();
        }
        return item.toString();
    }

    private void paged(String id, String fileName, String columns,
                       BiFunction<Map<String, String>, Integer, Object> page) {
        add(id, new Dataset(fileName, true, columns(columns), page));
    }

    private void add(String id, Dataset dataset) {
        datasets.put(id, dataset);
    }

    private static List<Column> columns(String spec) {
        return Arrays.stream(spec.split("\\|")).map(part -> part.split("=", 2)).map(pair -> new Column(pair[0], pair[1])).toList();
    }

    private static String sortBy(Map<String, String> q, String otherwise) {
        return q.getOrDefault("sortBy", otherwise);
    }

    private static String direction(Map<String, String> q, String otherwise) {
        return q.getOrDefault("sortDirection", otherwise);
    }

    private static boolean flag(Map<String, String> q, String key) {
        return Boolean.parseBoolean(q.get(key));
    }

    private static Boolean optionalFlag(Map<String, String> q, String key) {
        return q.get(key) == null ? null : Boolean.valueOf(q.get(key));
    }

    private static UUID uuid(Map<String, String> q, String key) {
        String value = q.get(key);
        return value == null || value.isBlank() ? null : UUID.fromString(value);
    }

    private static Integer number(Map<String, String> q, String key) {
        String value = q.get(key);
        return value == null || value.isBlank() ? null : Integer.valueOf(value);
    }

    private static LocalDate day(Map<String, String> q, String key) {
        String value = q.get(key);
        return value == null || value.isBlank() ? null : LocalDate.parse(value);
    }
}
