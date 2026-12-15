package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.HexFormat;
import java.util.UUID;
import java.util.zip.ZipInputStream;
import java.security.MessageDigest;

import com.eqms.service.FileStorageService;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import static org.assertj.core.api.Assertions.assertThat;

/** TRAINING-OWNER-CHOICES-2026-12-15: Q11 (which box "Đào tạo lại" is ticked for, APD.0009 and APD.0117) and Q12 (the execution date of APD.0117). */
@SpringBootTest
@Transactional
class TrainingFormChoicesTest {

    @Autowired private TrainingAttendanceListService attendance;
    @Autowired private TrainingStore store;
    @Autowired private TrainingExamPackService examPacks;
    @MockitoBean private FileStorageService files;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    private TrainingFlowFixture fixture;
    private UUID department;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
    }

    // ------------------------------------------------------------------ Q11: the box of APD.0009

    private static Map<String, Object> supplementary(String reason, String parentKind) {
        Map<String, Object> activity = new HashMap<>();
        activity.put("parent_activity_id", UUID.randomUUID());
        activity.put("kind", "RETRAINING");
        activity.put("kind_reason", reason);
        activity.put("parent_kind", parentKind);
        return activity;
    }

    @Test
    void aMakeUpForTheAbsentTicksTheBoxOfTheOriginalTraining() {
        assertThat(TrainingAssessmentLibraryService.trainingTypeOf(supplementary("ABSENT_MAKEUP", "INITIAL"))).isEqualTo("INITIAL");
        assertThat(TrainingAssessmentLibraryService.trainingTypeOf(supplementary("ABSENT_MAKEUP", "PERIODIC"))).isEqualTo("PERIODIC");
        assertThat(TrainingAssessmentLibraryService.trainingTypeOf(supplementary("ABSENT_MAKEUP", "UNPLANNED"))).isEqualTo("UNPLANNED");
        assertThat(TrainingAssessmentLibraryService.trainingTypeOf(supplementary("ABSENT_MAKEUP", "EXTERNAL"))).as("the form has no box for external training").isNull();
    }

    @Test
    void aTrainingForPeopleWhoFailedTicksRetraining() {
        assertThat(TrainingAssessmentLibraryService.trainingTypeOf(supplementary("FAILED_ASSESSMENT", "INITIAL"))).isEqualTo("RETRAINING");
    }

    // ------------------------------------------------------------------ Q11: the line "Training type" of APD.0117

    @Test
    void theAttendanceListCallsAMakeUpAMakeUp() {
        String label = ReflectionTestUtils.invokeMethod(TrainingAttendanceListService.class, "kind", Map.of("kind", "RETRAINING", "kind_reason", "ABSENT_MAKEUP"));
        assertThat(label).isEqualTo("Đào tạo bù / Make-up training");
    }

    // ------------------------------------------------------------------ Q12: the execution date

    private UUID activity(UUID parent, String kind, String reason, String status) {
        UUID id = UUID.randomUUID();
        String tag = id.toString().substring(0, 8);
        jdbc.update("insert into training_activities(id,training_number,base_number,parent_activity_id,organizer_department_id,year,serial,kind,kind_reason,status) values(?,?,?,?,?,?,?,?,?,?)",
                id, "TRN/T/26-" + tag, "TRN/T/26-" + tag, parent, department, 2026, Math.abs(id.hashCode() % 900) + 1, kind, reason, status);
        return id;
    }

    private UUID session(UUID activity, int no, LocalDate scheduled, LocalDate held, String topic) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_sessions(id, activity_id, session_no, method, assessment_method, external_trainer_name, scheduled_on, held_on) values (?,?,?,'CLASSROOM','TEST','Outside trainer',?,?)",
                id, activity, no, scheduled == null ? null : Date.valueOf(scheduled), held == null ? null : Date.valueOf(held));
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,?)", UUID.randomUUID(), id, topic);
        return id;
    }

    private String attendanceList(UUID activity) throws Exception {
        Object target = AopTestUtils.getUltimateTargetObject(attendance);
        Object data = ReflectionTestUtils.invokeMethod(target, "load", store.activity(activity).orElseThrow());
        byte[] template = getClass().getResourceAsStream("/training-annex/APD.0117.docx").readAllBytes();
        byte[] docx = ReflectionTestUtils.invokeMethod(target, "fill", template, data, "02");
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx)); XWPFWordExtractor text = new XWPFWordExtractor(doc)) {
            return text.getText();
        }
    }

    @Test
    void theExecutionDateStaysBlankUntilTheSessionWasHeld() throws Exception {
        UUID activity = activity(null, "UNPLANNED", "OTHER", "IN_PROGRESS");
        session(activity, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 10), "Held topic");
        session(activity, 2, LocalDate.of(2026, 11, 20), null, "Planned topic");

        String text = attendanceList(activity);

        assertThat(text).contains("Planned topic", "10/11/2026");
        assertThat(text).as("a planned date is not an execution date").doesNotContain("20/11/2026");
    }

    // ------------------------------------------------------------------ Q11: one activity for people who failed and people who were absent

    private UUID participant(UUID activity, UUID session, UserAccount person, String state, String result) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_participants(id, activity_id, session_id, person_user_id, full_name, employee_code, state, result) values (?,?,?,?,?,?,?,?)",
                id, activity, session, person.getId(), person.getFullName(), person.getEmployeeCode(), state, result);
        return id;
    }

    /** An initial class of two sessions and its supplementary training: {@code failed} failed the first topic and missed the second, {@code absent} missed the first. */
    private record Family(UUID root, UUID child, UUID childFirst, UUID childSecond, UUID failedOnFirst, UUID absentOnFirst, UUID failedOnSecond) {
    }

    private Family family(UserAccount failed, UserAccount absent) {
        UUID root = activity(null, "INITIAL", "NEW_HIRE", "COMPLETED");
        UUID first = session(root, 1, LocalDate.of(2026, 11, 3), LocalDate.of(2026, 11, 3), "Topic A");
        UUID second = session(root, 2, LocalDate.of(2026, 11, 4), LocalDate.of(2026, 11, 4), "Topic B");
        participant(root, first, failed, "ATTENDED", "FAILED");
        participant(root, first, absent, "ABSENT", "PENDING");
        participant(root, second, failed, "ABSENT", "PENDING");
        UUID child = activity(root, "RETRAINING", "FAILED_ASSESSMENT", "IN_PROGRESS");
        UUID childFirst = session(child, 1, LocalDate.of(2026, 11, 17), null, "Supplementary training: Topic A");
        UUID childSecond = session(child, 2, LocalDate.of(2026, 11, 18), null, "Supplementary training: Topic B");
        return new Family(root, child, childFirst, childSecond,
                participant(child, childFirst, failed, "INVITED", "PENDING"),
                participant(child, childFirst, absent, "INVITED", "PENDING"),
                participant(child, childSecond, failed, "INVITED", "PENDING"));
    }

    @Test
    void onlyThePersonWhoFailedThatTopicIsTrainedAgain() {
        Family f = family(fixture.user(department), fixture.user(department));

        assertThat(TrainingMakeUp.failedBefore(jdbc, f.failedOnFirst())).isTrue();
        assertThat(TrainingMakeUp.failedBefore(jdbc, f.absentOnFirst())).as("absent: the same training, later").isFalse();
        assertThat(TrainingMakeUp.failedBefore(jdbc, f.failedOnSecond())).as("failed topic A, only missed topic B").isFalse();
    }

    @Test
    void aMixedSupplementaryActivityIsNamedForBoth() throws Exception {
        Family f = family(fixture.user(department), fixture.user(department));

        assertThat(attendanceList(f.child())).contains("Đào tạo lại và đào tạo bù / Retraining and make-up training");
    }

    private static byte[] resource(String name) throws Exception {
        return TrainingFormChoicesTest.class.getResourceAsStream(name).readAllBytes();
    }

    /** The lines of the table of the facts whose box of the training type is ticked. */
    private static List<String> tickedTypes(byte[] docx) throws Exception {
        List<String> out = new ArrayList<>();
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx))) {
            for (var table : doc.getTables()) for (var row : table.getRows()) for (var cell : row.getTableCells()) for (var p : cell.getParagraphs()) for (var run : p.getRuns())
                for (var sym : run.getCTR().getSymArray()) if (sym.getChar() != null && (sym.getChar()[1] & 0xFF) == 0xFD) out.add(p.getText().toLowerCase(Locale.ROOT));
        }
        return out;
    }

    @Test
    void thePaperCopyOfEachTraineeHasTheBoxOfThatPerson() throws Exception {
        UserAccount failed = fixture.user(department), absent = fixture.user(department);
        UserAccount trainer = fixture.user(department, "training.activity.conduct", "training.activity.organize");
        Family f = family(failed, absent);
        jdbc.update("update training_sessions set delivery_mode = 'PAPER' where id = ?", f.childFirst());
        byte[] exam = TrainingAssessmentForm.build(resource("/forms/APD.0009.02.docx"), new TrainingAssessmentForm.Content(List.of(), false, false, List.of("Topic A"), "TRN/T/26-001", "RETRAINING", 45));
        // the file store is a stand-in (the virus scanner and the object storage do not run in a test); the row of the file is real
        when(files.readReportArtifact(any(), any())).thenReturn(exam);
        jdbc.update("insert into training_materials(id, activity_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,'EXAM',?,?,?,?,?,?,?)",
                UUID.randomUUID(), f.child(), "exam.docx", "exam.docx", "LOCAL", "exam.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", exam.length,
                HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(exam)), trainer.getId());

        Map<String, byte[]> copies = new HashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream((byte[]) examPacks.print(trainer, f.childFirst(), null, "docx").get("bytes")))) {
            for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) copies.put(entry.getName(), zip.readAllBytes());
        }

        byte[] ofFailed = copies.entrySet().stream().filter(e -> e.getKey().contains(failed.getEmployeeCode())).findFirst().orElseThrow().getValue();
        byte[] ofAbsent = copies.entrySet().stream().filter(e -> e.getKey().contains(absent.getEmployeeCode())).findFirst().orElseThrow().getValue();
        assertThat(tickedTypes(ofFailed)).singleElement().asString().contains("đào tạo lại");
        assertThat(tickedTypes(ofAbsent)).singleElement().asString().contains("lần đầu");
    }
}
