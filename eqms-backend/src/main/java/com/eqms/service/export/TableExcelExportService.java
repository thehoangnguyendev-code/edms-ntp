package com.eqms.service.export;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.AuditTrailService;
import com.eqms.util.DateTimeFormatUtils;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@Service
public class TableExcelExportService {
    public static final String MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private final CurrentUserService users;
    private final AuditTrailService audit;
    private final TransactionTemplate transaction;
    private final jakarta.persistence.EntityManager entityManager;
    private final java.util.concurrent.Semaphore generationSlots = new java.util.concurrent.Semaphore(2);
    public TableExcelExportService(CurrentUserService users, AuditTrailService audit, PlatformTransactionManager manager,
            jakarta.persistence.EntityManager entityManager) {
        this.users = users; this.audit = audit; this.transaction = new TransactionTemplate(manager);
        this.entityManager = entityManager;
        transaction.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_REPEATABLE_READ);
    }
    /**
     * The kind of object an export is recorded against: the one the screen it was made on shows, so the Audit Trail names it by that screen's menu ("All Documents", "Backup History")
     * and by the name of the file, and finds it with the other records of that screen (AUDIT-OBJECT-REGISTRY-2026-11-17, owner decision D5).
     */
    static String auditKind(String name) {
        return switch (name) {
            case "All_Document", "Documents_Owned_By_Me" -> "DOCUMENT";
            case "All_Revisions", "Revisions_Owned_By_Me", "Pending_Revisions" -> "REVISION";
            case "Controlled_Copies" -> "CONTROLLED_COPY";
            case "Users" -> "USER";
            case "Notifications" -> "NOTIFICATION";
            case "Access_Profiles" -> "ACCESS_PROFILE";
            case "Permission_Sets" -> "PERMISSION_SET";
            case "Audit_Trail" -> "AUDIT_TRAIL";
            case "Backups" -> "BACKUP";
            case "Backup_Rehearsals" -> "BACKUP_INSPECTION";
            case "Production_Restores" -> "BACKUP_RESTORE";
            case "Uncontrolled_Copies" -> "UNCONTROLLED_COPY";
            case "Scanned_Records" -> "EXECUTED_RECORD";
            case "Online_Records" -> "ONLINE_RECORD";
            case "Training_Sessions" -> "TRAINING_ACTIVITY";
            case "Training_Gaps" -> "TRAINING_COMPLIANCE";
            case "Training_Work_Suspensions" -> "TRAINING_WORK_SUSPENSION";
            case "Time_Limited_Users" -> "TIME_LIMITED_USER_GRANT";
            case "Logged_In_Users" -> "USER_SESSION";
            case "Access_Review_Items" -> "ACCESS_REVIEW_CAMPAIGN";
            case "Document_Impact_Assessments" -> "TRAINING_IMPACT_ASSESSMENT";
            case "Training_Personnel_Reviews" -> "TRAINING_PERSONNEL_REVIEW";
            case "Training_Tests" -> "TRAINING_ASSESSMENT";
            case "Job_Descriptions" -> "TRAINING_JOB_ASSIGNMENT";
            case "Document_Types" -> "DOCUMENT_TYPE";
            case "Document_Sub_Types" -> "DOCUMENT_SUB_TYPE";
            case "Departments" -> "DEPARTMENT";
            case "Positions" -> "POSITION";
            case "Business_Units" -> "BUSINESS_UNIT";
            case "SoD_Violations" -> "SOD_CONSTRAINT";
            default -> "TABLE_EXPORT";
        };
    }

    @FunctionalInterface public interface Rows { void write(TableExcelWriter writer) throws IOException; }

    public static final String CSV_MIME = "text/csv";
    /** Separates the chosen column names in the {@code columns} request parameter (no column name contains it). */
    public static final String COLUMN_SEPARATOR = "|";

    /** {@code format=csv} makes a CSV file; anything else (or nothing) is the Excel workbook. */
    static TableExcelWriter.Format formatOf(Map<String,String> query) {
        String value = query.get("format");
        if (value == null || value.isBlank() || "xlsx".equalsIgnoreCase(value)) return TableExcelWriter.Format.XLSX;
        if ("csv".equalsIgnoreCase(value)) return TableExcelWriter.Format.CSV;
        throw new IllegalArgumentException("Unknown export format");
    }

    /** The chosen columns, or null for every column. */
    static Set<String> columnsOf(Map<String,String> query) {
        String value = query.get("columns");
        if (value == null || value.isBlank()) return null;
        Set<String> names = new LinkedHashSet<>();
        for (String part : value.split("\\" + COLUMN_SEPARATOR)) if (!part.isBlank()) names.add(part.trim());
        return names;
    }

    public ResponseEntity<StreamingResponseBody> generate(String name, Map<String,String> query, Rows source) throws IOException {
        var actor = users.requireCurrentUser();
        TableExcelWriter.Format format = formatOf(query);
        Set<String> chosenColumns = columnsOf(query);
        String extension = format == TableExcelWriter.Format.CSV ? ".csv" : ".xlsx";
        String filename = name + "_" + DateTimeFormatter.ofPattern("ddMMyyyy_HHmm")
                .withZone(DateTimeFormatUtils.ZONE).format(Instant.now()) + extension;
        Path file = Files.createTempFile("eqms-table-export-", extension);
        file.toFile().deleteOnExit();
        if (!generationSlots.tryAcquire()) {
            Files.deleteIfExists(file);
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Excel exports are busy; try again shortly");
        }
        try {
            transaction.executeWithoutResult(status -> {
                try (TableExcelWriter writer = new TableExcelWriter(format, chosenColumns)) {
                    // Bulk audit export consumes a signature and must retain its normal write semantics.
                    if ("Audit_Trail".equals(name)) source.write(writer);
                    else try (var readScope = new TableExportReadScope(entityManager)) { source.write(writer); }
                    try (OutputStream output = Files.newOutputStream(file)) { writer.write(output); }
                    String checksum;
                    try (InputStream input = Files.newInputStream(file)) {
                        MessageDigest digest = MessageDigest.getInstance("SHA-256");
                        input.transferTo(new java.security.DigestOutputStream(OutputStream.nullOutputStream(), digest));
                        checksum = HexFormat.of().formatHex(digest.digest());
                    }
                    Map<String,String> criteria = new TreeMap<>(query);
                    // Never place authentication/e-signature material in the audit payload.
                    criteria.keySet().removeIf(k -> k.toLowerCase(Locale.ROOT).matches(".*(token|secret|password|signature).*"));
                    criteria.remove("page"); criteria.remove("limit"); criteria.remove("size");
                    UUID registerId = UUID.nameUUIDFromBytes(("table-export:" + name).getBytes(StandardCharsets.UTF_8));
                    audit.logAs(actor, auditKind(name), filename, registerId, "EXPORT", null, null,
                            "Generated " + (format == TableExcelWriter.Format.CSV ? "CSV" : "Excel") + " file=" + filename + "; records=" + writer.recordCount()
                            + "; SHA-256=" + checksum + "; criteria=" + criteria);
                } catch (IOException ex) { throw new UncheckedIOException(ex); }
                  catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
            });
            long length = Files.size(file);
            StreamingResponseBody body = output -> {
                try { Files.copy(file, output); } finally { Files.deleteIfExists(file); }
            };
            return ResponseEntity.ok().contentType(MediaType.parseMediaType(format == TableExcelWriter.Format.CSV ? CSV_MIME : MIME)).contentLength(length)
                    .header(HttpHeaders.CACHE_CONTROL, "no-store")
                    .header("X-Content-Type-Options", "nosniff")
                    .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename).build().toString())
                    .body(body);
        } catch (RuntimeException | IOException ex) { Files.deleteIfExists(file); throw ex; }
        finally { generationSlots.release(); }
    }

}
