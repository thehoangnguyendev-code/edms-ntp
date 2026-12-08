package com.eqms.controller;

import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.service.OnlyOfficeDocumentEditService;
import com.eqms.service.RevisionService;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Two endpoints reached by the {@code onlyoffice-documentserver} container itself, not by a
 * logged-in browser -- both authenticated by the short-lived, revision-scoped JWT minted in
 * {@code OnlyOfficeDocumentEditService#buildEditorConfig} (query param {@code token}), not by an
 * EQMS session cookie. Registered under {@code /onlyoffice/**}, permitted in
 * {@code SecurityConfig} the same way the controlled-copy portal's signed-token links are --
 * see that class's comment for the precedent.
 *
 * <p>The session-authenticated "open an editing session" endpoint lives on
 * {@link RevisionController} instead (under {@code /revisions/{id}/onlyoffice/edit-config}),
 * since that one IS called by a logged-in browser and needs the normal permission/session stack.
 */
@RestController
@RequestMapping("/onlyoffice")
public class OnlyOfficeController {

    private static final Logger log = LoggerFactory.getLogger(OnlyOfficeController.class);

    private final RevisionService revisionService;
    private final OnlyOfficeDocumentEditService onlyOfficeDocumentEditService;
    private final com.eqms.service.training.TrainingFileService trainingFiles;
    private final com.eqms.service.training.TrainingAssessmentEditService trainingEdits;
    private final com.eqms.service.training.TrainingFormTemplateService trainingTemplates;
    private final com.eqms.service.ReportPlatformService reportPlatform;
    private final com.eqms.service.report.ReportPreviewFileService reportPreviews;

    public OnlyOfficeController(RevisionService revisionService, OnlyOfficeDocumentEditService onlyOfficeDocumentEditService, com.eqms.service.training.TrainingFileService trainingFiles,
                                com.eqms.service.training.TrainingAssessmentEditService trainingEdits, com.eqms.service.training.TrainingFormTemplateService trainingTemplates, com.eqms.service.ReportPlatformService reportPlatform, com.eqms.service.report.ReportPreviewFileService reportPreviews) {
        this.reportPlatform = reportPlatform;
        this.reportPreviews = reportPreviews;
        this.trainingEdits = trainingEdits;
        this.trainingTemplates = trainingTemplates;
        this.revisionService = revisionService;
        this.onlyOfficeDocumentEditService = onlyOfficeDocumentEditService;
        this.trainingFiles = trainingFiles;
    }

    private com.eqms.service.RevisionComparisonService revisionComparisons;

    @org.springframework.beans.factory.annotation.Autowired
    void setRevisionComparisons(com.eqms.service.RevisionComparisonService revisionComparisons) {
        this.revisionComparisons = revisionComparisons;
    }

    /** The document server's fetch of the comparison of a revision with the Effective one, to show in the read-only viewer. */
    @GetMapping("/stored-file/revision-compare/{id}")
    public ResponseEntity<byte[]> revisionComparison(@PathVariable UUID id, @RequestParam String token, @RequestParam(required = false) UUID baseline, @RequestParam(required = false) String comparison) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken(com.eqms.service.RevisionComparisonService.TOKEN_PURPOSE, id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(revisionComparisons.bytesForViewer(id, baseline, comparison));
    }

    /** One pane of the side-by-side comparison: the chosen revision (final text) or the revision being worked on. The token names the revision and the pane. */
    @GetMapping("/stored-file/revision-side-final/{id}")
    public ResponseEntity<byte[]> sideBySideBaseline(@PathVariable UUID id, @RequestParam String token, @RequestParam String content) throws Exception {
        return sidePane(com.eqms.service.RevisionComparisonService.PANE_BASELINE_PURPOSE, id, token, content);
    }

    @GetMapping("/stored-file/revision-side-current/{id}")
    public ResponseEntity<byte[]> sideBySideCurrent(@PathVariable UUID id, @RequestParam String token, @RequestParam String content) throws Exception {
        return sidePane(com.eqms.service.RevisionComparisonService.PANE_CURRENT_PURPOSE, id, token, content);
    }

    private ResponseEntity<byte[]> sidePane(String purpose, UUID id, String token, String content) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken(purpose, id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(revisionComparisons.paneBytes(id, purpose, content));
    }

    /** The document server's fetch of a stored training file (a Word file) to show in the read-only viewer. */
    @GetMapping("/stored-file/training-material/{id}")
    public ResponseEntity<byte[]> trainingMaterial(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("training-material", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(trainingFiles.materialBytesForViewer(id));
    }

    /** The document server's fetch of a scanned Word file of a person to show in the read-only viewer. */
    @GetMapping("/stored-file/training-evidence/{id}")
    public ResponseEntity<byte[]> trainingEvidence(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("training-evidence", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(trainingFiles.evidenceBytesForViewer(id));
    }

    /** The document server's fetch of a CSV or XLSX report file to show in the read-only viewer. */
    @GetMapping("/stored-file/report-artifact/{id}")
    public ResponseEntity<byte[]> reportArtifact(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("report-artifact", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(reportPlatform.artifactBytesForViewer(id));
    }

    /** The document server's fetch of the working copy (CSV or XLSX) shown at the Output step of Create Report. */
    @GetMapping("/stored-file/report-preview/{id}")
    public ResponseEntity<byte[]> reportPreview(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("report-preview", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(reportPreviews.bytesForViewer(id));
    }

    /** The document server's fetch of a form template (a Word file) to show in the read-only viewer. */
    @GetMapping("/stored-file/training-form-template/{id}")
    public ResponseEntity<byte[]> trainingFormTemplate(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("training-form-template", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(trainingTemplates.bytesForViewer(id));
    }

    /** The document server's fetch of the working file of an edit session of a training file. */
    @GetMapping("/stored-file/training-edit/{id}")
    public ResponseEntity<byte[]> trainingEdit(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyTrainingEditToken(id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(trainingEdits.bytesForEditor(id));
    }

    /** The save webhook of an edit session of a training file. Same protocol as the revision callback: the body always says {"error": 0} unless the save failed. */
    @PostMapping("/training-callback/{id}")
    public ResponseEntity<Map<String, Object>> trainingCallback(@PathVariable UUID id, @RequestParam String token, @RequestBody JsonNode body) {
        int errorCode = 0;
        try {
            onlyOfficeDocumentEditService.verifyTrainingEditToken(id, token);
            int status = body.path("status").asInt(-1);
            log.info("OnlyOffice callback for training edit session {}: status={}", id, status);
            if (status == OnlyOfficeDocumentEditService.STATUS_SAVE || status == OnlyOfficeDocumentEditService.STATUS_FORCE_SAVE) {
                String fileUrl = body.path("url").asText(null);
                if (fileUrl == null || fileUrl.isBlank()) throw new IllegalStateException("OnlyOffice callback did not include a file url");
                trainingEdits.applySave(id, onlyOfficeDocumentEditService.downloadCallbackFile(fileUrl), resolveEditingUserId(body), status == OnlyOfficeDocumentEditService.STATUS_SAVE);
            } else if (status == 4) {
                trainingEdits.close(id);
            }
        } catch (Exception ex) {
            log.error("OnlyOffice save-callback failed for training edit session {}: {}", id, ex.toString(), ex);
            errorCode = 1;
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("error", errorCode);
        return ResponseEntity.ok(response);
    }

    @org.springframework.beans.factory.annotation.Autowired
    private com.eqms.service.onlinerecord.OnlineRecordService onlineRecords;

    /** The document server's fetch of the working version of an online record. */
    @GetMapping("/stored-file/online-record-edit/{id}")
    public ResponseEntity<byte[]> onlineRecordEdit(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("online-record-edit", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(onlineRecords.bytesForOnlyOffice(id));
    }

    /** The document server's fetch of a version of an online record for the read-only viewer. */
    @GetMapping("/stored-file/online-record/{id}")
    public ResponseEntity<byte[]> onlineRecordView(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("online-record", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(onlineRecords.bytesForOnlyOffice(id));
    }

    /** The tracked-changes comparison of a version with the approved version before it. */
    @GetMapping("/stored-file/online-record-compare/{id}")
    public ResponseEntity<byte[]> onlineRecordCompare(@PathVariable UUID id, @RequestParam String token) throws Exception {
        onlyOfficeDocumentEditService.verifyStoredFileToken("online-record-compare", id, token);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(onlineRecords.comparisonBytes(id));
    }

    /** The save webhook of an online record. Same protocol as the revision callback: the body says {"error": 0} unless the save failed. */
    @PostMapping("/online-record-callback/{id}")
    public ResponseEntity<Map<String, Object>> onlineRecordCallback(@PathVariable UUID id, @RequestParam String token, @RequestBody JsonNode body) {
        int errorCode = 0;
        try {
            onlyOfficeDocumentEditService.verifyStoredFileToken("online-record-edit", id, token);
            int status = body.path("status").asInt(-1);
            log.info("OnlyOffice callback for online record version {}: status={}", id, status);
            if (status == OnlyOfficeDocumentEditService.STATUS_SAVE || status == OnlyOfficeDocumentEditService.STATUS_FORCE_SAVE) {
                String fileUrl = body.path("url").asText(null);
                if (fileUrl == null || fileUrl.isBlank()) throw new IllegalStateException("OnlyOffice callback did not include a file url");
                onlineRecords.applySave(id, onlyOfficeDocumentEditService.downloadCallbackFile(fileUrl), status == OnlyOfficeDocumentEditService.STATUS_SAVE);
            }
        } catch (Exception ex) {
            log.error("OnlyOffice save-callback failed for online record version {}: {}", id, ex.toString(), ex);
            errorCode = 1;
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("error", errorCode);
        return ResponseEntity.ok(response);
    }

    /** OnlyOffice's initial fetch of the document to edit. */
    @GetMapping("/source-file/{revisionId}")
    public ResponseEntity<byte[]> sourceFile(@PathVariable UUID revisionId, @RequestParam String token) throws Exception {
        DocumentRevisionRecord revision = revisionService.requireRevisionForOnlyOfficeToken(revisionId, token);
        byte[] content = revisionService.readCurrentSourceFileBytes(revision);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(content);
    }

    /**
     * OnlyOffice's ConvertService fetch of an arbitrary local temp file (not a revision's own
     * stored source) -- see {@code OnlyOfficeDocumentEditService#convertLocalFileToPdf}, used by
     * the e-signature preview and publishing/template PDF renderers.
     */
    @GetMapping("/local-file")
    public ResponseEntity<byte[]> localFile(@RequestParam String token) throws Exception {
        java.nio.file.Path path = onlyOfficeDocumentEditService.verifyLocalFileToken(token);
        byte[] content = java.nio.file.Files.readAllBytes(path);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(content);
    }

    /**
     * OnlyOffice's save webhook. Must always return {@code {"error": 0}} on the HTTP 200 body
     * (per OnlyOffice's own protocol) even when EQMS-side processing fails, or the document
     * server will endlessly retry the same callback.
     */
    @PostMapping("/callback/{revisionId}")
    public ResponseEntity<Map<String, Object>> callback(
            @PathVariable UUID revisionId,
            @RequestParam String token,
            @RequestBody JsonNode body
    ) {
        int errorCode = 0;
        try {
            int status = body.path("status").asInt(-1);
            log.info("OnlyOffice callback for revision {}: status={} key={}", revisionId, status, body.path("key").asText(""));
            if (status == OnlyOfficeDocumentEditService.STATUS_SAVE || status == OnlyOfficeDocumentEditService.STATUS_FORCE_SAVE) {
                String fileUrl = body.path("url").asText(null);
                if (fileUrl == null || fileUrl.isBlank()) {
                    throw new IllegalStateException("OnlyOffice callback did not include a file url");
                }
                byte[] editedContent = onlyOfficeDocumentEditService.downloadCallbackFile(fileUrl);
                revisionService.applyOnlyOfficeCallback(revisionId, token, editedContent, resolveEditingUserId(body));
            }
        } catch (Exception ex) {
            // Logged, not rethrown -- OnlyOffice's protocol only inspects the {"error": ...} body
            // field, and a non-zero error here just makes it retry the identical callback rather
            // than surface the failure to the editing user. Operators should watch this log for
            // repeated callback failures instead.
            log.error("OnlyOffice save-callback failed for revision {}: {}", revisionId, ex.toString(), ex);
            // Tell OnlyOffice the save failed so it keeps the edited document and retries,
            // instead of discarding the user's edits after a false "saved" acknowledgement.
            errorCode = 1;
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("error", errorCode);
        return ResponseEntity.ok(response);
    }

    /**
     * The document server lists, in the callback body, the ids of the users who edited the document
     * (the ids our editor config supplied). The last one is the person whose changes are being saved,
     * which is who the sync-back must be attributed to -- the URL token only says who opened the
     * session first, which for a shared (co-editing / live-view) session may be a viewer.
     */
    private UUID resolveEditingUserId(JsonNode body) {
        JsonNode users = body.path("users");
        if (!users.isArray()) {
            return null;
        }
        for (int i = users.size() - 1; i >= 0; i--) {
            try {
                return UUID.fromString(users.get(i).asText(""));
            } catch (IllegalArgumentException ignored) {
                // not one of our user ids; try the previous entry
            }
        }
        return null;
    }
}
