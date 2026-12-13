package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A Training Assessment is never deleted: it is obsoleted (owner 2026-12-11). Real database, so the triggers and the revision numbers are the real ones. */
@SpringBootTest
@Transactional
class TrainingAssessmentObsoleteTest {
    @Autowired JdbcTemplate jdbc;

    private final TrainingAccess access = mock(TrainingAccess.class);
    private final TrainingStore store = mock(TrainingStore.class);
    private TrainingAssessmentLibraryService library;
    private final UserAccount actor = new UserAccount();
    private String code;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        UUID me = jdbc.queryForObject("select id from app_users limit 1", UUID.class);
        actor.setId(me);
        when(access.has(any(), any(String[].class))).thenReturn(true);
        TrainingShadow shadow = mock(TrainingShadow.class);
        when(shadow.around(any(), any(), any(), any(), anyBoolean(), any())).thenAnswer(i -> ((Supplier<Object>) i.getArgument(5)).get());
        ElectronicSignatureService signatures = mock(ElectronicSignatureService.class);
        ElectronicSignature signature = mock(ElectronicSignature.class);
        when(signature.getId()).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any())).thenReturn(signature);
        library = new TrainingAssessmentLibraryService(jdbc, access, store, signatures, mock(AuditTrailService.class), new ObjectMapper(),
                mock(TrainingFileService.class), mock(com.eqms.service.OnlyOfficeDocumentEditService.class), mock(TrainingPreviewMarking.class), shadow);
        code = "TAS-T-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private UUID def(int versionNo, String revision, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_assessment_defs(id, code, version_no, revision_number, name, kind, status, created_by, updated_by) values (?,?,?,?,'T','CHECKLIST',?,?,?)",
                id, code, versionNo, revision, status, actor.getId(), actor.getId());
        jdbc.update("insert into training_assessment_def_items(id, def_id, item_no, kind, prompt, options, correct, points) values (?,?,1,'CHECK','a','[]'::jsonb,'[\"CORRECT\"]'::jsonb,1)", UUID.randomUUID(), id);
        return id;
    }

    private static TrainingAssessmentLibraryService.ObsoleteRequest why(String token) {
        return new TrainingAssessmentLibraryService.ObsoleteRequest("no longer used", token);
    }

    private Map<String, Object> stored(UUID id) {
        return jdbc.queryForMap("select status, obsoleted_by, obsoleted_at, obsolete_reason, obsolete_signature_id from training_assessment_defs where id = ?", id);
    }

    @Test
    void aDraftIsObsoletedAndKeepsItsRowAndLines() {
        UUID id = def(1, "0.0.1", "DRAFT");
        library.obsolete(actor, id, why(null));
        assertThat(stored(id)).containsEntry("status", "OBSOLETED").containsEntry("obsoleted_by", actor.getId()).containsEntry("obsolete_reason", "no longer used");
        assertThat(stored(id).get("obsoleted_at")).isNotNull();
        assertThat(jdbc.queryForObject("select count(*) from training_assessment_def_items where def_id = ?", Integer.class, id)).isEqualTo(1);
    }

    @Test
    void aReasonIsRequired() {
        UUID id = def(1, "0.0.1", "DRAFT");
        assertThatThrownBy(() -> library.obsolete(actor, id, new TrainingAssessmentLibraryService.ObsoleteRequest(" ", null))).hasMessage("TRAINING_REASON_REQUIRED");
    }

    @Test
    void anEffectiveOneNeedsASignature() {
        UUID id = def(1, "1.0.0", "EFFECTIVE");
        assertThatThrownBy(() -> library.obsolete(actor, id, why(null))).hasMessage("TRAINING_SIGNATURE_REQUIRED");
        library.obsolete(actor, id, why("tok"));
        assertThat(stored(id)).containsEntry("status", "OBSOLETED");
        assertThat(stored(id).get("obsolete_signature_id")).isNotNull();
    }

    @Test
    void anEffectiveOneNeedsTheApprovePermission() {
        UUID id = def(1, "1.0.0", "EFFECTIVE");
        when(access.has(any(), any(String[].class))).thenAnswer(i -> !Arrays.asList(i.getArguments()).contains("training.assessment.approve"));
        assertThatThrownBy(() -> library.obsolete(actor, id, why("tok"))).isInstanceOf(SecurityException.class);
    }

    @Test
    void aPendingOneIsRefused() {
        UUID id = def(1, "0.0.1", "PENDING_APPROVAL");
        assertThatThrownBy(() -> library.obsolete(actor, id, why("tok"))).hasMessageContaining("TRAINING_ASSESSMENT_CANNOT_OBSOLETE");
    }

    @Test
    void anEffectiveOneWithAnOpenDraftIsRefused() {
        UUID effective = def(1, "1.0.0", "EFFECTIVE");
        def(2, "1.0.1", "DRAFT");
        assertThatThrownBy(() -> library.obsolete(actor, effective, why("tok"))).hasMessageContaining("TRAINING_ASSESSMENT_CANNOT_OBSOLETE");
    }

    @Test
    void anObsoletedDraftLeavesItsNumberUsedAndTheNextDraftTakesTheNextOne() {
        UUID effective = def(1, "1.0.0", "EFFECTIVE");
        UUID draft = def(2, "1.0.1", "DRAFT");
        library.obsolete(actor, draft, why(null));
        Map<String, Object> next = library.upgradeRevision(actor, effective);
        assertThat(next.get("revisionNumber")).isEqualTo("1.0.2");
    }

    @Test
    void afterTheEffectiveOneIsObsoletedNoNewRevisionStarts() {
        UUID id = def(1, "1.0.0", "EFFECTIVE");
        library.obsolete(actor, id, why("tok"));
        assertThatThrownBy(() -> library.upgradeRevision(actor, id)).hasMessageContaining("TRAINING_ASSESSMENT_NOT_APPROVED");
    }

    @Test
    void anActivityCannotChooseAnObsoletedOne() {
        UUID id = def(1, "1.0.0", "OBSOLETED");
        UUID activity = UUID.randomUUID();
        when(store.activityForUpdate(activity)).thenReturn(java.util.Optional.of(Map.of("status", "PLANNED", "kind", "INITIAL")));
        assertThatThrownBy(() -> library.choose(actor, activity, new TrainingAssessmentLibraryService.ChooseRequest(id))).hasMessageContaining("TRAINING_ASSESSMENT_NOT_APPROVED");
    }

    @Test
    void theDetailSaysWhoObsoletedItAndOffersNothing() {
        UUID id = def(1, "0.0.1", "DRAFT");
        Map<String, Object> out = library.obsolete(actor, id, why(null));
        assertThat(out.get("obsoleteReason")).isEqualTo("no longer used");
        assertThat(out.get("obsoletedByName")).isNotNull();
        assertThat((Map<String, Object>) cast(out.get("capabilities"))).containsEntry("obsolete", false).containsEntry("edit", false).doesNotContainKey("delete");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> cast(Object value) { return (Map<String, Object>) value; }

    @Test
    void theOldDeleteAddressIsGone() {
        List<String> posts = Arrays.stream(com.eqms.controller.training.TrainingAssessmentLibraryController.class.getDeclaredMethods())
                .map(m -> m.getAnnotation(PostMapping.class)).filter(a -> a != null).flatMap(a -> Arrays.stream(a.value())).toList();
        assertThat(posts).contains("/assessments/{id}/obsolete").doesNotContain("/assessments/{id}/delete");
    }

    @Test
    void theDatabaseRefusesToDeleteAnAssessment() {
        UUID id = def(1, "0.0.1", "DRAFT");
        assertThatThrownBy(() -> jdbc.update("delete from training_assessment_defs where id = ?", id)).hasMessageContaining("cannot be deleted");
    }

    @Test
    void theDatabaseRefusesToChangeAnObsoletedOne() {
        UUID id = def(1, "0.0.1", "OBSOLETED");
        assertThatThrownBy(() -> jdbc.update("update training_assessment_defs set name = 'x' where id = ?", id)).hasMessageContaining("cannot be changed");
    }
}
