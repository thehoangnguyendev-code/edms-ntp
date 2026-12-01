package com.eqms.service.training;

import com.eqms.dto.controlledcopypolicy.ControlledCopyStatusMarking;
import com.eqms.service.ControlledCopyPdfMarkingService;
import com.eqms.service.FileStorageService;
import com.eqms.service.OnlyOfficeDocumentEditService;
import com.eqms.service.UncontrolledCopyPolicyService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * SOP.0001 5.3.2: the people are trained on a revision that is not yet Effective, so Document Control gets a copy of it marked "FOR ONLY INFORMATION" to print, write the planned training
 * date on and give to each department. The copy is made from the approved file of the revision when the training opens, and it is added to the Training Materials of the activity (the
 * content of the training is still reviewed and approved as for any material, SOP.0003 5.3.5). It is not a controlled or an uncontrolled copy: no number, no distribution record.
 */
@Service
public class TrainingInformationCopyService {
    private static final Logger log = LoggerFactory.getLogger(TrainingInformationCopyService.class);
    public static final String WATERMARK = "FOR ONLY INFORMATION";

    private final JdbcTemplate jdbc;
    private final FileStorageService files;
    private final OnlyOfficeDocumentEditService onlyOffice;
    private final ControlledCopyPdfMarkingService marking;
    private final UncontrolledCopyPolicyService policy;
    private final TrainingFileService trainingFiles;

    public TrainingInformationCopyService(JdbcTemplate jdbc, FileStorageService files, OnlyOfficeDocumentEditService onlyOffice, ControlledCopyPdfMarkingService marking,
                                          UncontrolledCopyPolicyService policy, TrainingFileService trainingFiles) {
        this.jdbc = jdbc;
        this.files = files;
        this.onlyOffice = onlyOffice;
        this.marking = marking;
        this.policy = policy;
        this.trainingFiles = trainingFiles;
    }

    /** The name of the file, which is also what tells that the copy of this revision is already in the materials. */
    static String fileName(String documentNumber, String revisionNumber) {
        return (documentNumber + "_" + revisionNumber + "_FOR-ONLY-INFORMATION.pdf").replaceAll("[^A-Za-z0-9._-]", "-");
    }

    /**
     * Makes the copy of every revision of the activity that waits for its training and adds it to the Training Materials. Once for each revision (a copy that is already there is not made
     * again). Never throws: the training goes on without the copy (the Document Control person can add the file by hand), and the reason is in the log.
     *
     * @return the number of copies added
     */
    public int addCopies(UUID activityId, UUID actorId) {
        int added = 0;
        try {
            Map<String, Object> activity = jdbc.queryForList("select id, training_number, status, created_by from training_activities where id = ?", activityId).stream().findFirst().orElse(null);
            if (activity == null || !"PLANNED".equals(String.valueOf(activity.get("status")))) return 0;
            for (Map<String, Object> revision : jdbc.queryForList("select id, document_number, revision_number, file_path, file_name from document_revisions where training_activity_id = ? and status_code = 'PENDING_TRAINING' order by document_number", activityId)) {
                String name = fileName(String.valueOf(revision.get("document_number")), String.valueOf(revision.get("revision_number")));
                Integer there = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and original_name = ?", Integer.class, activityId, name);
                if (there != null && there > 0) continue;
                try {
                    byte[] pdf = informationPdf(revision, String.valueOf(activity.get("training_number")));
                    UUID uploader = actorId != null ? actorId : (UUID) activity.get("created_by");
                    if (trainingFiles.addGeneratedMaterial(uploader, activityId, pdf, name, "Training copy " + revision.get("document_number") + " " + revision.get("revision_number") + " (For only information)")) added++;
                } catch (Exception failure) {
                    log.warn("The copy 'For only information' of {} {} was not added to the training {}: {}", revision.get("document_number"), revision.get("revision_number"), activity.get("training_number"), failure.getMessage());
                }
            }
        } catch (Exception failure) {
            log.warn("The copies 'For only information' of the training {} were not made: {}", activityId, failure.getMessage());
        }
        return added;
    }

    private byte[] informationPdf(Map<String, Object> revision, String trainingNumber) throws java.io.IOException {
        String path = String.valueOf(revision.get("file_path"));
        if (revision.get("file_path") == null) throw new IllegalStateException("The revision has no file");
        String sourceName = revision.get("file_name") == null ? "revision.docx" : String.valueOf(revision.get("file_name"));
        byte[] source = files.readFile(path);
        byte[] pdf;
        if (sourceName.toLowerCase(java.util.Locale.ROOT).endsWith(".pdf")) {
            pdf = source;
        } else {
            Path temp = Files.createTempFile("training-copy-", ".docx");
            Path cleaned = null;
            try {
                Files.write(temp, source);
                // the approved text, without the tracked changes of the drafting
                cleaned = com.eqms.util.DocxSignature.isDocx(temp) ? com.eqms.util.DocxMarkupCleaner.cleanedCopy(temp) : temp;
                pdf = onlyOffice.convertLocalFileToPdf(cleaned, sourceName);
            } finally {
                Files.deleteIfExists(temp);
                if (cleaned != null && !cleaned.equals(temp)) Files.deleteIfExists(cleaned);
            }
        }
        ControlledCopyStatusMarking forced = new ControlledCopyStatusMarking(
                Boolean.TRUE, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null
        ).mergedOver(policy.markingFor(policy.loadOrDefault()));
        List<String> lines = List.of(WATERMARK, revision.get("document_number") + " " + revision.get("revision_number") + " - not yet effective - " + trainingNumber);
        return marking.applyStatusMarking(pdf, forced, lines, List.of());
    }
}
