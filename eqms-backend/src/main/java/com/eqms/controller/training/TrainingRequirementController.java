package com.eqms.controller.training;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.training.TrainingRequirementService;
import com.eqms.service.training.TrainingRequirementService.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

/** Training requirements (APD.0118): the plan of the trainings of a year. Every command is checked again in the service. */
@RestController
@RequestMapping("/training/requirements")
public class TrainingRequirementController {
    private final TrainingRequirementService requirements;
    private final CurrentUserService users;

    public TrainingRequirementController(TrainingRequirementService requirements, CurrentUserService users) {
        this.requirements = requirements;
        this.users = users;
    }

    @GetMapping
    public ResponseEntity<?> list(@RequestParam(required = false) Integer year, @RequestParam(required = false) String status, @RequestParam(required = false) String search,
                                  @RequestParam(required = false) String kind, @RequestParam(required = false) UUID departmentId,
                                  @RequestParam(required = false) String dueFrom, @RequestParam(required = false) String dueTo,
                                  @RequestParam(required = false) String createdFrom, @RequestParam(required = false) String createdTo,
                                  @RequestParam(defaultValue = "false") boolean waitingForMe,
                                  @RequestParam(required = false) UUID reviewerId, @RequestParam(required = false) UUID approverId,
                                  @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
                                  @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(requirements.list(users.requireCurrentUser(), year, status, search,
                new TrainingRequirementService.ListFilters(kind, departmentId, dueFrom, dueTo, createdFrom, createdTo, waitingForMe, reviewerId, approverId), sortBy, sortDirection, page, limit));
    }

    @GetMapping("/list-people")
    public ResponseEntity<?> listPeople() { return ResponseEntity.ok(requirements.listPeople(users.requireCurrentUser())); }

    @GetMapping("/suggestions")
    public ResponseEntity<?> suggestions(@RequestParam(required = false) Integer year, @RequestParam(required = false) UUID departmentId, @RequestParam(defaultValue = "false") boolean plantWide) {
        return ResponseEntity.ok(Map.of("data", requirements.suggestions(users.requireCurrentUser(), year, departmentId, plantWide)));
    }

    @GetMapping("/review-months")
    public ResponseEntity<?> reviewMonths() { return ResponseEntity.ok(Map.of("data", requirements.reviewMonths(users.requireCurrentUser()))); }

    @GetMapping("/reviewed-documents")
    public ResponseEntity<?> reviewedDocuments(@RequestParam String month) { return ResponseEntity.ok(Map.of("data", requirements.reviewedDocuments(users.requireCurrentUser(), month))); }

    @PostMapping
    public ResponseEntity<?> create(@RequestBody CreateRequest request) { return ResponseEntity.ok(requirements.create(users.requireCurrentUser(), request)); }

    @GetMapping("/{id}")
    public ResponseEntity<?> get(@PathVariable UUID id) { return ResponseEntity.ok(requirements.open(users.requireCurrentUser(), id)); }

    @PutMapping("/{id}")
    public ResponseEntity<?> save(@PathVariable UUID id, @RequestBody SaveRequest request) { return ResponseEntity.ok(requirements.save(users.requireCurrentUser(), id, request)); }

    @GetMapping("/{id}/eligible-approvers")
    public ResponseEntity<?> eligible(@PathVariable UUID id, @RequestParam String step, @RequestParam(required = false) UUID excludeUserId, @RequestParam(required = false) String search,
                                      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(requirements.eligibleApprovers(users.requireCurrentUser(), id, step, excludeUserId, search, page, limit));
    }

    @PostMapping("/{id}/submit")
    public ResponseEntity<?> submit(@PathVariable UUID id, @RequestBody SubmitRequest request) { return ResponseEntity.ok(requirements.submit(users.requireCurrentUser(), id, request)); }

    @PostMapping("/{id}/transfer")
    public ResponseEntity<?> transfer(@PathVariable UUID id, @RequestBody TransferRequest request) { return ResponseEntity.ok(requirements.transfer(users.requireCurrentUser(), id, request)); }

    @GetMapping("/{id}/eligible-preparers")
    public ResponseEntity<?> eligiblePreparers(@PathVariable UUID id, @RequestParam(required = false) String search, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(requirements.eligiblePreparers(users.requireCurrentUser(), id, search, page, limit));
    }

    @PostMapping("/{id}/review")
    public ResponseEntity<?> review(@PathVariable UUID id, @RequestBody SignRequest request) { return ResponseEntity.ok(requirements.review(users.requireCurrentUser(), id, request)); }

    @PostMapping("/{id}/approve")
    public ResponseEntity<?> approve(@PathVariable UUID id, @RequestBody SignRequest request) { return ResponseEntity.ok(requirements.approve(users.requireCurrentUser(), id, request)); }

    @PostMapping("/{id}/reject")
    public ResponseEntity<?> reject(@PathVariable UUID id, @RequestBody RejectRequest request) { return ResponseEntity.ok(requirements.reject(users.requireCurrentUser(), id, request)); }

    @PostMapping("/lines/{lineId}/postpone")
    public ResponseEntity<?> postpone(@PathVariable UUID lineId, @RequestBody PostponeRequest request) { return ResponseEntity.ok(requirements.postpone(users.requireCurrentUser(), lineId, request)); }

    @PostMapping("/lines/{lineId}/open-activity")
    public ResponseEntity<?> open(@PathVariable UUID lineId) { return ResponseEntity.ok(requirements.openActivity(users.requireCurrentUser(), lineId)); }

    @PostMapping("/lines/{lineId}/qa-sign")
    public ResponseEntity<?> qaSign(@PathVariable UUID lineId, @RequestBody QaRequest request) { return ResponseEntity.ok(requirements.qaSign(users.requireCurrentUser(), lineId, request)); }
}
