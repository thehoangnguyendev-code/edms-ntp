package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Controlled Copy Recalls" (REPORT-PHASE2-2026-12-06, owner ticked B2e): the controlled copies that were recalled in a batch (scanned returns): the batch, the copy and its document, how the scan
 * was matched to the copy and what came of it. A person needs documents.controlled_copy.recall; the scope of the template and what the Document Control list shows the person decide which copies are listed,
 * as for the Controlled Copies type. Never a column: the scanned file, its name, its place in the storage, its checksum, the virus scan signature or the code read from the page.
 */
@Component
public class ControlledCopyRecallReportMetadataProvider extends ReportSourceBase {
    private final DocumentReportVisibility visibility;

    public ControlledCopyRecallReportMetadataProvider(DocumentReportVisibility visibility) {
        this.visibility = visibility;
        column("batchNumber", "Recall Batch Number", "b.batch_number");
        column("itemNumber", "Item", "i.item_no");
        column("controlledCopyNumber", "Controlled Copy Number", "cc.controlled_copy_number");
        column("documentNumber", "Document Number", "cc.document_number");
        column("matchStatus", "Match With the Copy", ReportQueryKit.words("i.match_status"));
        column("outcome", "Outcome", ReportQueryKit.words("i.outcome"));
        column("batchStatus", "Batch Status", ReportQueryKit.words("b.status"));
        group("Copy", "documentName", "Document Name", "cc.document_title");
        group("Copy", "revision", "Revision", "cc.revision_number");
        group("Copy", "department", "Department", "dep.name");
        group("Copy", "businessUnit", "Business Unit", "bu.name");
        group("Copy", "recipient", "Recipient", "coalesce(ru.full_name, cc.recipient_name)");
        group("Batch", "recallReason", "Recall Reason", "b.recall_reason");
        group("Batch", "batchCreatedBy", "Batch Created By", ReportQueryKit.person("b.created_by_user_id"));
        group("Batch", "committedBy", "Batch Committed By", ReportQueryKit.person("b.committed_by_user_id"));
        group("Dates", "batchCreatedAt", "Batch Created At", ReportQueryKit.timestamp("b.created_at"));
        group("Dates", "committedAt", "Batch Committed At", ReportQueryKit.timestamp("b.committed_at"));
        group("Dates", "receivedAt", "Copies Received At", ReportQueryKit.timestamp("b.received_at"));
        group("Dates", "recalledAt", "Copy Recalled At", ReportQueryKit.utcTimestamp("cc.recalled_at"));
        group("Matching", "matchMessage", "Matching Message", "i.match_message");
        group("Matching", "executedRecord", "Executed Record", "er.record_number");
        dateColumn("batchCreatedAt"); dateColumn("committedAt"); dateColumn("receivedAt"); dateColumn("recalledAt");
        search("Search recalls", "b.batch_number", "cc.controlled_copy_number", "cc.document_number");
        lookup("matchStatus", "Match With the Copy", "i.match_status");
        lookup("outcome", "Outcome", "i.outcome");
        lookup("batchStatus", "Batch Status", "b.status");
        range("created", "Batch created", "batchCreatedAt", ReportQueryKit.day("b.created_at"));
    }

    public String code() { return "CONTROLLED_COPY_RECALLS"; }
    public String name() { return "Controlled Copy Recalls"; }
    public String description() { return "Controlled copies recalled in a batch: the batch, the copy, how the scan was matched and the outcome."; }
    public List<String> usePermissions() { return List.of("documents.controlled_copy.recall"); }
    public String identityColumn() { return "i.id"; }
    public String defaultSort() { return "batchCreatedAt"; }
    public List<String> requiredFields() { return List.of("batchNumber", "controlledCopyNumber", "outcome"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        String grants = ReportQueryKit.grants(actor, scopes, "bu.name", "dep.name", "(b.created_by_user_id=? or b.committed_by_user_id=?)",
                () -> List.of(actor.getId(), actor.getId()), args);
        // An item that matched no copy has no document: it is still listed (left joins), a report never drops a record silently; only the whole-system scope sees such an item.
        StringBuilder sql = new StringBuilder("""
                from controlled_copy_recall_items i join controlled_copy_recall_batches b on b.id=i.batch_id
                left join controlled_copies cc on cc.id=i.controlled_copy_id left join documents d on d.id=cc.document_id
                left join departments dep on dep.id=d.department_id left join business_units bu on bu.id=d.business_unit_id
                left join app_users ru on ru.id=cc.recipient_user_id left join executed_records er on er.id=i.executed_record_id where (
                """).append(grants).append(")");
        ReportQueryKit.and(sql, args, visibility.controlledCopies(actor, "cc"));
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
