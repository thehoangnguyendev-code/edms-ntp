package com.eqms.controller;

import org.springframework.format.annotation.DateTimeFormat;

import com.eqms.service.onlinerecord.OnlineRecordService;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

/** Online records (DEC-DOC-2026-12-06-01). Every permission and state rule is held by {@link OnlineRecordService}. */
@RestController
@RequestMapping("/online-records")
public class OnlineRecordController {
    private final OnlineRecordService records;

    public OnlineRecordController(OnlineRecordService records) {
        this.records = records;
    }

    @GetMapping
    public Map<String, Object> list(@RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit, @RequestParam(required = false) String search,
                                    @RequestParam(required = false) String status, @RequestParam(required = false) String myRole, @RequestParam(required = false) String usage, @RequestParam(defaultValue = "false") boolean waitingForMe,
                                    @RequestParam(required = false) UUID documentTypeId, @RequestParam(required = false) UUID departmentId,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate approvedFrom,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate approvedTo,
                                    @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection) {
        return records.list(page, limit, new OnlineRecordService.ListFilter(search, status, myRole, documentTypeId, departmentId, approvedFrom, approvedTo, usage, waitingForMe), sortBy, sortDirection);
    }

    @GetMapping("/filter-options")
    public Map<String, Object> filterOptions() {
        return records.filterOptions();
    }

    @GetMapping("/create-options/{documentId}")
    public Map<String, Object> createOptions(@PathVariable UUID documentId) {
        return records.createOptions(documentId);
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody OnlineRecordService.CreateRequest request) {
        return records.create(request);
    }

    @GetMapping("/{id}")
    public Map<String, Object> get(@PathVariable UUID id) {
        return records.get(id);
    }

    @PostMapping("/{id}/open")
    public Map<String, Object> open(@PathVariable UUID id) {
        return records.openForUpdate(id);
    }

    @GetMapping("/versions/{versionId}/changes")
    public Map<String, Object> changes(@PathVariable UUID versionId) {
        return records.changes(versionId);
    }

    @GetMapping("/versions/{versionId}/edit-config")
    public ObjectNode editConfig(@PathVariable UUID versionId) {
        return records.editConfig(versionId);
    }

    @GetMapping("/versions/{versionId}/view-config")
    public ObjectNode viewConfig(@PathVariable UUID versionId, @RequestParam(defaultValue = "false") boolean compare, @RequestParam(required = false) UUID baseVersionId) {
        return records.viewConfig(versionId, compare, baseVersionId);
    }

    @GetMapping("/versions/{versionId}/difference")
    public Map<String, Object> difference(@PathVariable UUID versionId, @RequestParam(required = false) UUID baseVersionId) {
        return records.difference(versionId, baseVersionId);
    }

    @PostMapping("/versions/{versionId}/submit")
    public Map<String, Object> submit(@PathVariable UUID versionId, @RequestBody OnlineRecordService.SubmitRequest request) {
        return records.submit(versionId, request);
    }

    @PostMapping("/versions/{versionId}/approve")
    public Map<String, Object> approve(@PathVariable UUID versionId, @RequestBody OnlineRecordService.DecisionRequest request) {
        return records.approve(versionId, request);
    }

    @PostMapping("/versions/{versionId}/reject")
    public Map<String, Object> reject(@PathVariable UUID versionId, @RequestBody OnlineRecordService.DecisionRequest request) {
        return records.reject(versionId, request);
    }

    @PostMapping("/versions/{versionId}/hand-over")
    public Map<String, Object> handOver(@PathVariable UUID versionId, @RequestBody OnlineRecordService.HandOverRequest request) {
        return records.handOver(versionId, request);
    }

    @PostMapping("/versions/{versionId}/discard")
    public Map<String, Object> discard(@PathVariable UUID versionId, @RequestBody OnlineRecordService.DecisionRequest request) {
        return records.discard(versionId, request);
    }

    // ---- the signature chain (DEC-DOC-2026-12-06-06)

    @PostMapping("/{id}/chain/setup")
    public Map<String, Object> startChainSetup(@PathVariable UUID id) {
        return records.startChainSetup(id);
    }

    @GetMapping("/versions/{versionId}/boxes")
    public Map<String, Object> boxes(@PathVariable UUID versionId) {
        return records.boxes(versionId);
    }

    @PutMapping("/{id}/chain")
    public Map<String, Object> saveChain(@PathVariable UUID id, @RequestBody OnlineRecordService.ChainRequest request) {
        return records.saveChain(id, request);
    }

    @PostMapping("/{id}/chain/activate")
    public Map<String, Object> activateChain(@PathVariable UUID id, @RequestBody OnlineRecordService.DecisionRequest request) {
        return records.activateChain(id, request);
    }

    @PutMapping("/{id}/chain/steps/{stepNo}/signer")
    public Map<String, Object> replaceSigner(@PathVariable UUID id, @PathVariable int stepNo, @RequestBody OnlineRecordService.ReplaceSignerRequest request) {
        return records.replaceSigner(id, stepNo, request);
    }

    @PutMapping("/{id}/updater")
    public Map<String, Object> replaceUpdater(@PathVariable UUID id, @RequestBody OnlineRecordService.ReplaceUpdaterRequest request) {
        return records.replaceUpdater(id, request);
    }

    @PostMapping("/versions/{versionId}/sign")
    public Map<String, Object> sign(@PathVariable UUID versionId, @RequestBody OnlineRecordService.DecisionRequest request) {
        return records.sign(versionId, request);
    }

    @GetMapping("/versions/{versionId}/pdf")
    public org.springframework.http.ResponseEntity<byte[]> pdf(@PathVariable UUID versionId) {
        byte[] bytes = records.exportPdf(versionId);
        return org.springframework.http.ResponseEntity.ok()
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, org.springframework.http.ContentDisposition.attachment().filename(records.exportName(versionId)).build().toString())
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF).body(bytes);
    }
}
