package com.eqms.service.onlinerecord;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ClamAvScanService;
import com.eqms.service.FileStorageService;
import com.eqms.service.NotificationDispatcher;
import com.eqms.service.OnlyOfficeDocumentEditService;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.SecurityChangeSignatureService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** DEC-DOC-2026-12-06-01: the refusals of an online record. Nothing is written when a rule refuses. */
class OnlineRecordServiceRulesTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final CurrentUserService currentUser = mock(CurrentUserService.class);
    private final PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
    private final SecurityChangeSignatureService signatures = mock(SecurityChangeSignatureService.class);
    private final OnlineRecordService service = new OnlineRecordService(jdbc, currentUser, permissions, mock(AuditTrailService.class), signatures, mock(FileStorageService.class),
            mock(ClamAvScanService.class), mock(OnlyOfficeDocumentEditService.class), mock(NotificationDispatcher.class), mock(UserAccountRepository.class), mock(PlatformTransactionManager.class));

    private final UUID me = UUID.randomUUID(), other = UUID.randomUUID(), document = UUID.randomUUID(), record = UUID.randomUUID(), version = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);

    @BeforeEach
    void setUp() {
        when(actor.getId()).thenReturn(me);
        when(currentUser.requireCurrentUser()).thenReturn(actor);
        when(jdbc.queryForList(contains("from documents where id"), eq(document))).thenReturn(List.of(Map.of("id", document, "document_number", "APD.1", "document_name", "List")));
        when(jdbc.queryForList(contains("from online_records r join documents"), eq(record))).thenReturn(List.of(Map.of("id", record, "document_id", document, "record_no", "APD.1-R01", "name", "List")));
    }

    private void versionIs(String status, UUID editedBy) {
        when(jdbc.queryForList(contains("from online_record_versions where id = ?"), eq(version)))
                .thenReturn(List.of(Map.of("id", version, "record_id", record, "status", status, "edited_by", editedBy, "version_no", 2)));
    }

    private void approverIs(UUID approver) {
        when(jdbc.queryForList(contains("from online_record_settings s"), eq(document))).thenReturn(List.of(Map.of("approver_user_id", approver)));
    }

    private void refusedWithoutWriting(Runnable action, Class<? extends Throwable> type, String code) {
        assertThatThrownBy(action::run).isInstanceOf(type).hasMessageContaining(code);
        verify(jdbc, never()).update(any(String.class), any(Object[].class));
        verifyNoInteractions(signatures);
    }

    @Test
    void theEditorCannotApproveHisOwnUpdateEvenWhenNamedApprover() {
        versionIs("PENDING_APPROVAL", me);
        approverIs(me);
        refusedWithoutWriting(() -> service.approve(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_APPROVER_IS_EDITOR");
    }

    @Test
    void onlyTheNamedApproverDecides() {
        versionIs("PENDING_APPROVAL", other);
        approverIs(other);
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        refusedWithoutWriting(() -> service.approve(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.reject(version, new OnlineRecordService.DecisionRequest("no", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void aVersionThatDoesNotWaitCannotBeDecided() {
        versionIs("APPROVED", other);
        approverIs(me);
        refusedWithoutWriting(() -> service.approve(version, new OnlineRecordService.DecisionRequest("ok", "token")), RuntimeException.class, "ONLINE_RECORD_INVALID_STATE");
    }

    @Test
    void aRecordWithoutASignatureChainCannotBeOpenedWhenTheDocumentNamesNoApprover() {
        when(jdbc.queryForList(contains("from online_records where id = ? for update"), eq(record))).thenReturn(List.of(Map.of("id", record, "document_id", document, "chain_status", "NONE")));
        when(jdbc.queryForObject(contains("from online_record_updaters where record_id = ? and user_id = ?"), eq(Integer.class), any(), any())).thenReturn(1);
        when(permissions.hasPermission(actor, OnlineRecordService.P_UPDATE)).thenReturn(true);
        when(jdbc.queryForObject(contains("from online_record_versions where record_id = ? and status in"), eq(Integer.class), eq(record))).thenReturn(0);
        when(jdbc.queryForList(contains("from document_revisions where document_id = ? and status_code = 'EFFECTIVE'"), eq(document)))
                .thenReturn(List.of(Map.of("id", UUID.randomUUID(), "revision_number", "1.0", "file_name", "a.docx", "file_path", "p")));
        when(jdbc.queryForList(contains("from online_record_versions where record_id = ? and version_no = 1"), eq(String.class), eq(record))).thenReturn(List.of("1.0"));
        refusedWithoutWriting(() -> service.openForUpdate(record), RuntimeException.class, "ONLINE_RECORD_CHAIN_REQUIRED");
    }

    @Test
    void aRecordMadeFromAnOlderRevisionIsStoppedAndCannotBeOpened() {
        when(jdbc.queryForList(contains("from online_records where id = ? for update"), eq(record))).thenReturn(List.of(Map.of("id", record, "document_id", document, "chain_status", "ACTIVE")));
        when(jdbc.queryForObject(contains("from online_record_updaters where record_id = ? and user_id = ?"), eq(Integer.class), any(), any())).thenReturn(1);
        when(permissions.hasPermission(actor, OnlineRecordService.P_UPDATE)).thenReturn(true);
        when(jdbc.queryForObject(contains("from online_record_versions where record_id = ? and status in"), eq(Integer.class), eq(record))).thenReturn(0);
        when(jdbc.queryForList(contains("from document_revisions where document_id = ? and status_code = 'EFFECTIVE'"), eq(document)))
                .thenReturn(List.of(Map.of("id", UUID.randomUUID(), "revision_number", "2.0", "file_name", "a.docx", "file_path", "p")));
        when(jdbc.queryForList(contains("from online_record_versions where record_id = ? and version_no = 1"), eq(String.class), eq(record))).thenReturn(List.of("1.0"));
        refusedWithoutWriting(() -> service.openForUpdate(record), RuntimeException.class, "ONLINE_RECORD_STOPPED");
    }

    @Test
    void aRecordIsNotMadeFromADocumentOfATypeThatDoesNotAllowIt() {
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        when(jdbc.queryForObject(contains("allows_online_records"), eq(Boolean.class), eq(document))).thenReturn(false);
        refusedWithoutWriting(() -> service.create(new OnlineRecordService.CreateRequest(document, "x", List.of(me), false)), RuntimeException.class, "ONLINE_RECORD_NOT_ENABLED");
    }

    @Test
    void aWorkingVersionIsHandedOverOnlyByItsHolderOrTheManager() {
        versionIs("EDITING", other);
        refusedWithoutWriting(() -> service.handOver(version, new OnlineRecordService.HandOverRequest(other, "left")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void aHandOverNeedsAReason() {
        versionIs("EDITING", me);
        when(jdbc.queryForObject(contains("from online_record_updaters where record_id = ? and user_id = ?"), eq(Integer.class), any(), any())).thenReturn(1);
        when(permissions.hasPermission(actor, OnlineRecordService.P_UPDATE)).thenReturn(true);
        refusedWithoutWriting(() -> service.handOver(version, new OnlineRecordService.HandOverRequest(other, " ")), RuntimeException.class, "ONLINE_RECORD_REASON_REQUIRED");
    }

    @Test
    void aRecordIsMadeOnlyByThoseWhoManageRecords() {
        refusedWithoutWriting(() -> service.create(new OnlineRecordService.CreateRequest(document, "x", List.of(me), false)), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void replacingTheUpdaterNeedsThePermissionToManage() {
        refusedWithoutWriting(() -> service.replaceUpdater(record, new OnlineRecordService.ReplaceUpdaterRequest(me, other, "left", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void replacingTheUpdaterNeedsAReason() {
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        when(jdbc.queryForList(contains("from online_records where id = ? for update"), eq(record))).thenReturn(List.of(Map.of("id", record, "document_id", document)));
        refusedWithoutWriting(() -> service.replaceUpdater(record, new OnlineRecordService.ReplaceUpdaterRequest(me, other, " ", "token")), RuntimeException.class, "ONLINE_RECORD_REASON_REQUIRED");
    }

    @Test
    void aRecordNoLongerUsedHasNoUpdaterToReplace() {
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        when(jdbc.queryForList(contains("from online_records where id = ? for update"), eq(record))).thenReturn(List.of(Map.of("id", record, "document_id", document)));
        // no Effective revision of the document is found, so the record is not in use
        refusedWithoutWriting(() -> service.replaceUpdater(record, new OnlineRecordService.ReplaceUpdaterRequest(me, other, "left the company", "token")), RuntimeException.class, "ONLINE_RECORD_STOPPED");
    }

    @Test
    void aNamedApproverWithoutThePermissionToApproveIsRefused() {
        versionIs("PENDING_APPROVAL", other);
        approverIs(me);
        when(permissions.hasPermission(actor, OnlineRecordService.P_APPROVE)).thenReturn(false);
        refusedWithoutWriting(() -> service.approve(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.reject(version, new OnlineRecordService.DecisionRequest("no", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void aNamedUpdaterWithoutThePermissionToUpdateCannotEditOrSubmit() {
        versionIs("EDITING", me);
        when(jdbc.queryForObject(contains("select document_id from online_records"), eq(UUID.class), any())).thenReturn(document);
        when(jdbc.queryForObject(contains("from online_record_updaters where record_id = ? and user_id = ?"), eq(Integer.class), any(), any())).thenReturn(1);
        when(permissions.hasPermission(actor, OnlineRecordService.P_UPDATE)).thenReturn(false);
        refusedWithoutWriting(() -> service.editConfig(version), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.submit(version, new OnlineRecordService.SubmitRequest("r", "b", "token", Map.of())), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void openingARecordForUpdateNeedsTheNameAndThePermission() {
        when(jdbc.queryForList(contains("from online_records where id = ? for update"), eq(record))).thenReturn(List.of(Map.of("id", record)));
        when(jdbc.queryForObject(contains("from online_record_updaters where record_id = ? and user_id = ?"), eq(Integer.class), any(), any())).thenReturn(1);
        when(permissions.hasPermission(actor, OnlineRecordService.P_UPDATE)).thenReturn(false);
        refusedWithoutWriting(() -> service.openForUpdate(record), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    // ---- DEC-DOC-2026-12-06-06: the signature chain

    private void chainIsActive() {
        when(jdbc.queryForList(contains("from online_records r join documents"), eq(record)))
                .thenReturn(List.of(Map.of("id", record, "document_id", document, "record_no", "APD.1-R01", "name", "List", "chain_status", "ACTIVE")));
    }

    private void itIsTheTurnOf(UUID signer) {
        when(jdbc.queryForList(contains("from online_record_chain_steps cs join online_record_versions v"), eq(version)))
                .thenReturn(List.of(Map.of("stepNo", 2, "orderNo", 2, "label", "Reviewed by", "updater", false, "userId", signer)));
    }

    @Test
    void withAChainTheSingleApprovalIsRefused() {
        chainIsActive();
        versionIs("PENDING_APPROVAL", other);
        approverIs(me);
        when(permissions.hasPermission(actor, OnlineRecordService.P_APPROVE)).thenReturn(true);
        refusedWithoutWriting(() -> service.approve(version, new OnlineRecordService.DecisionRequest("ok", "token")), RuntimeException.class, "ONLINE_RECORD_USE_SIGN");
    }

    @Test
    void onlyTheOneWhoseTurnItIsSignsOrSendsBack() {
        chainIsActive();
        versionIs("PENDING_APPROVAL", other);
        itIsTheTurnOf(UUID.randomUUID());
        when(permissions.hasPermission(actor, OnlineRecordService.P_APPROVE)).thenReturn(true);
        refusedWithoutWriting(() -> service.sign(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.reject(version, new OnlineRecordService.DecisionRequest("no", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void theOneWhoUpdatedCannotSignALaterBox() {
        chainIsActive();
        versionIs("PENDING_APPROVAL", me);
        itIsTheTurnOf(me);
        when(permissions.hasPermission(actor, OnlineRecordService.P_APPROVE)).thenReturn(true);
        refusedWithoutWriting(() -> service.sign(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_APPROVER_IS_EDITOR");
    }

    @Test
    void itsTurnWithoutThePermissionToApproveIsRefused() {
        chainIsActive();
        versionIs("PENDING_APPROVAL", other);
        itIsTheTurnOf(me);
        when(permissions.hasPermission(actor, OnlineRecordService.P_APPROVE)).thenReturn(false);
        refusedWithoutWriting(() -> service.sign(version, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void aVersionThatDoesNotWaitCannotBeSigned() {
        chainIsActive();
        versionIs("EDITING", other);
        refusedWithoutWriting(() -> service.sign(version, new OnlineRecordService.DecisionRequest("ok", "token")), RuntimeException.class, "ONLINE_RECORD_INVALID_STATE");
    }

    @Test
    void theBoxesAreSetUpByWhoManages() {
        refusedWithoutWriting(() -> service.startChainSetup(record), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.saveChain(record, new OnlineRecordService.ChainRequest(List.of())), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.activateChain(record, new OnlineRecordService.DecisionRequest("ok", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        refusedWithoutWriting(() -> service.replaceSigner(record, 2, new OnlineRecordService.ReplaceSignerRequest(other, "left", "token")), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
    }

    @Test
    void thePdfIsForThoseWhoMaintainTheRecordAndOnlyWhenEverybodySigned() {
        versionIs("APPROVED", other);
        refusedWithoutWriting(() -> service.exportPdf(version), AccessDeniedException.class, "ONLINE_RECORD_ACCESS_DENIED");
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        chainIsActive();
        when(jdbc.queryForObject(contains("from online_record_chain_steps where record_id"), eq(Integer.class), any())).thenReturn(4);
        when(jdbc.queryForObject(contains("from online_record_version_signatures where version_id"), eq(Integer.class), any())).thenReturn(3);
        refusedWithoutWriting(() -> service.exportPdf(version), RuntimeException.class, "ONLINE_RECORD_PDF_NOT_ALLOWED");
    }

    @Test
    void givingUpTheSetupPutsTheRecordBackWithoutAChain() {
        chainIsActive();
        when(jdbc.queryForList(contains("from online_record_versions where id = ?"), eq(version)))
                .thenReturn(List.of(Map.of("id", version, "record_id", record, "status", "EDITING", "kind", "SETUP", "edited_by", me, "version_no", 2, "edit_key", "k")));
        when(permissions.hasPermission(actor, OnlineRecordService.P_MANAGE)).thenReturn(true);
        service.discard(version, new OnlineRecordService.DecisionRequest("not needed", null));
        verify(jdbc).update(contains("delete from online_record_chain_steps"), eq(record));
        verify(jdbc).update(contains("set chain_status = 'NONE'"), eq(record));
    }
}
