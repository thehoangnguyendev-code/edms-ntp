package com.eqms.controller.training;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.training.TrainingActivityService;
import com.eqms.service.training.TrainingActivityService.*;
import com.eqms.service.training.TrainingApprovalService;
import com.eqms.service.training.TrainingRows;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Training activities, their sessions and people, and the approval steps. Every command is checked again in the service. */
@RestController
@RequestMapping("/training")
public class TrainingActivityController {
    public record DesignateRequest(String step, UUID assigneeUserId) {}
    public record ReassignRequest(UUID assigneeUserId, String reason) {}
    public record StepRequest(String step, Integer version, String signatureToken) {}

    private final TrainingActivityService activities;
    private final TrainingApprovalService approvals;
    private final CurrentUserService users;

    public TrainingActivityController(TrainingActivityService activities, TrainingApprovalService approvals, CurrentUserService users) {
        this.activities = activities;
        this.approvals = approvals;
        this.users = users;
    }

    /** The lifecycle stepper of a record that is being created and does not exist yet (ACTIVITY, ASSESSMENT). */
    @GetMapping("/workflows/new/{type}")
    public ResponseEntity<?> newWorkflow(@PathVariable String type) {
        users.requireCurrentUser();
        return switch (type) {
            case "ACTIVITY" -> ResponseEntity.ok(com.eqms.service.training.TrainingWorkflows.newActivity());
            case "ASSESSMENT" -> ResponseEntity.ok(com.eqms.service.training.TrainingWorkflows.assessment(null, false));
            default -> ResponseEntity.notFound().build();
        };
    }

    @GetMapping("/activities")
    public ResponseEntity<?> list(@RequestParam(required = false) String search, @RequestParam(required = false) String status, @RequestParam(required = false) String kind,
                                  @RequestParam(required = false) UUID departmentId, @RequestParam(required = false) Integer year, @RequestParam(required = false) String documentNumber,
                                  @RequestParam(defaultValue = "false") boolean overdue,
                                  @RequestParam(required = false) String method, @RequestParam(required = false) String kindReason, @RequestParam(required = false) Boolean onPaper,
                                  @RequestParam(required = false) String scheduledFrom, @RequestParam(required = false) String scheduledTo,
                                  @RequestParam(required = false) String dueFrom, @RequestParam(required = false) String dueTo,
                                  @RequestParam(required = false) String createdFrom, @RequestParam(required = false) String createdTo,
                                  @RequestParam(defaultValue = "false") boolean waitingForMe, @RequestParam(required = false) String unit,
                                  @RequestParam(defaultValue = "createdAt") String sortBy,
                                  @RequestParam(defaultValue = "desc") String sortDirection, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(activities.list(users.requireCurrentUser(), search, status, kind, departmentId, year, documentNumber, overdue,
                new TrainingActivityService.ListFilters(method, kindReason, onPaper, scheduledFrom, scheduledTo, dueFrom, dueTo, createdFrom, createdTo, waitingForMe, unit), sortBy, sortDirection, page, limit));
    }

    @PostMapping("/activities")
    public ResponseEntity<?> create(@RequestBody CreateRequest request) { return ResponseEntity.ok(activities.create(users.requireCurrentUser(), request)); }

    @GetMapping("/activities/{id}")
    public ResponseEntity<?> get(@PathVariable UUID id) { return ResponseEntity.ok(activities.get(users.requireCurrentUser(), id)); }

    @GetMapping("/activities/{id}/impact-lines")
    public ResponseEntity<?> impactLines(@PathVariable UUID id) { return ResponseEntity.ok(activities.impactLines(users.requireCurrentUser(), id)); }

    @GetMapping("/activities/{id}/overview")
    public ResponseEntity<?> overview(@PathVariable UUID id, @RequestParam(required = false) UUID sessionId,
            @RequestParam(defaultValue = "false") boolean participantContext) {
        return ResponseEntity.ok(activities.overview(users.requireCurrentUser(), id, sessionId, participantContext));
    }

    @GetMapping("/activities/{id}/participants")
    public ResponseEntity<?> participantPage(@PathVariable UUID id, @RequestParam(required = false) UUID sessionId,
            @RequestParam(defaultValue = "ALL") String group, @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit,
            @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
            @RequestParam(required = false) String attendance) {
        return ResponseEntity.ok(activities.participantPage(users.requireCurrentUser(), id, sessionId, group, search, page, limit, sortBy, sortDirection, attendance));
    }

    @PutMapping("/activities/{id}")
    public ResponseEntity<?> update(@PathVariable UUID id, @RequestBody UpdateRequest request) { return ResponseEntity.ok(activities.update(users.requireCurrentUser(), id, request)); }

    @PutMapping("/activities/{id}/gmp")
    public ResponseEntity<?> setGmp(@PathVariable UUID id, @RequestBody TrainingActivityService.GmpRequest request) { return ResponseEntity.ok(activities.setGmp(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/sessions")
    public ResponseEntity<?> addSession(@PathVariable UUID id, @RequestBody SessionRequest request) { return ResponseEntity.ok(activities.addSession(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/participants")
    public ResponseEntity<?> addParticipants(@PathVariable UUID id, @RequestBody ParticipantsRequest request) { return ResponseEntity.ok(activities.addParticipants(users.requireCurrentUser(), id, request)); }

    @GetMapping("/activities/{id}/sessions/{sessionId}/suggested-participants")
    public ResponseEntity<?> suggested(@PathVariable UUID id, @PathVariable UUID sessionId) {
        return ResponseEntity.ok(Map.of("data", activities.suggestedParticipants(users.requireCurrentUser(), id, sessionId)));
    }

    @PostMapping("/activities/{id}/confirm-list")
    public ResponseEntity<?> confirmList(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.confirmList(users.requireCurrentUser(), id, request)); }

    @GetMapping("/activities/{id}/eligible-approvers")
    public ResponseEntity<?> eligible(@PathVariable UUID id, @RequestParam String step, @RequestParam(required = false) String search,
                                      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(activities.eligibleApprovers(users.requireCurrentUser(), id, step, search, page, limit));
    }

    @PutMapping("/activities/{id}/approvers")
    public ResponseEntity<?> designate(@PathVariable UUID id, @RequestBody DesignateRequest request) {
        return ResponseEntity.ok(activities.designate(users.requireCurrentUser(), id, request.step(), request.assigneeUserId()));
    }

    /** Save: the two approvers of the content (first and second), chosen together by the organizer. */
    @PutMapping("/activities/{id}/approver-pair")
    public ResponseEntity<?> saveApprovers(@PathVariable UUID id, @RequestBody TrainingActivityService.ApproversRequest request) {
        return ResponseEntity.ok(activities.saveApprovers(users.requireCurrentUser(), id, request));
    }

    @PostMapping("/activities/{id}/submit-for-approval")
    public ResponseEntity<?> submitForApproval(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.submitForApproval(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/reject-content")
    public ResponseEntity<?> rejectContent(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.rejectContent(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/approvers/{assignmentId}/reassign")
    public ResponseEntity<?> reassign(@PathVariable UUID id, @PathVariable UUID assignmentId, @RequestBody ReassignRequest request) {
        return ResponseEntity.ok(activities.reassign(users.requireCurrentUser(), id, assignmentId, request.assigneeUserId(), request.reason()));
    }

    @PostMapping("/activities/{id}/confirm-content")
    public ResponseEntity<?> confirmContent(@PathVariable UUID id, @RequestBody StepRequest request) {
        return ResponseEntity.ok(activities.confirmContent(users.requireCurrentUser(), id, request.step(), new CommandRequest(request.version(), null, request.signatureToken())));
    }

    @PostMapping("/activities/{id}/notify")
    public ResponseEntity<?> notifyActivity(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.notifyActivity(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/resend-notifications")
    public ResponseEntity<?> resendNotifications(@PathVariable UUID id) { return ResponseEntity.ok(activities.resendInvitations(users.requireCurrentUser(), id)); }

    @PostMapping("/activities/{id}/start-training")
    public ResponseEntity<?> startTraining(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.startTraining(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/verify-self-reading")
    public ResponseEntity<?> verifySelfReading(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.verifySelfReading(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/send-attendance-list")
    public ResponseEntity<?> sendAttendanceList(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.sendAttendanceList(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/finish-training")
    public ResponseEntity<?> finishTraining(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.finishTraining(users.requireCurrentUser(), id, request)); }


    @PostMapping("/activities/{id}/confirm-completion")
    public ResponseEntity<?> complete(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.confirmCompletion(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/cancel")
    public ResponseEntity<?> cancel(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.cancel(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/supplementary")
    public ResponseEntity<?> supplementary(@PathVariable UUID id, @RequestBody SupplementaryRequest request) { return ResponseEntity.ok(activities.supplementary(users.requireCurrentUser(), id, request)); }

    @PostMapping("/sessions/{id}/hold")
    public ResponseEntity<?> hold(@PathVariable UUID id, @RequestBody(required = false) HoldRequest request) { return ResponseEntity.ok(activities.holdSession(users.requireCurrentUser(), id, request)); }

    @PostMapping("/sessions/{id}/postpone")
    public ResponseEntity<?> postpone(@PathVariable UUID id, @RequestBody PostponeRequest request) { return ResponseEntity.ok(activities.postponeSession(users.requireCurrentUser(), id, request)); }

    @PostMapping("/participants/{id}/remove")
    public ResponseEntity<?> removeParticipant(@PathVariable UUID id, @RequestBody ReasonRequest request) { return ResponseEntity.ok(activities.removeParticipant(users.requireCurrentUser(), id, request)); }

    @PostMapping("/participants/{id}/planned-absence")
    public ResponseEntity<?> plannedAbsence(@PathVariable UUID id, @RequestBody ReasonRequest request) { return ResponseEntity.ok(activities.setPlannedAbsence(users.requireCurrentUser(), id, request)); }

    @PostMapping("/participants/{id}/attendance/correct")
    public ResponseEntity<?> correctAttendance(@PathVariable UUID id, @RequestBody TrainingActivityService.CorrectionRequest request) { return ResponseEntity.ok(activities.correctAttendance(users.requireCurrentUser(), id, request)); }

    @PostMapping("/participants/{id}/participation")
    public ResponseEntity<?> participation(@PathVariable UUID id, @RequestBody TrainingActivityService.ParticipationRequest request) { return ResponseEntity.ok(activities.setParticipation(users.requireCurrentUser(), id, request)); }

    /** The trainer records Absent for everyone of the session whose absence was announced before it. */
    @PostMapping("/sessions/{id}/announced-absences")
    public ResponseEntity<?> announcedAbsences(@PathVariable UUID id) { return ResponseEntity.ok(activities.recordAnnouncedAbsences(users.requireCurrentUser(), id)); }

    @PostMapping("/participants/{id}/attendance")
    public ResponseEntity<?> attendance(@PathVariable UUID id, @RequestBody AttendanceRequest request) { return ResponseEntity.ok(activities.recordAttendance(users.requireCurrentUser(), id, request)); }

    /** The trainer reminds a person of a self-reading who has not signed yet. */
    @PostMapping("/participants/{id}/cannot-read")
    public ResponseEntity<?> excuseReader(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.excuseReader(users.requireCurrentUser(), id, request)); }

    @PostMapping("/participants/{id}/remind-read")
    public ResponseEntity<?> remindRead(@PathVariable UUID id) { return ResponseEntity.ok(activities.remindToRead(users.requireCurrentUser(), id)); }

    @PostMapping("/participants/{id}/assessments")
    public ResponseEntity<?> assessment(@PathVariable UUID id, @RequestBody AssessmentRequest request) { return ResponseEntity.ok(activities.recordAssessment(users.requireCurrentUser(), id, request)); }

    @PostMapping("/me/participations/{id}/confirm-read")
    public ResponseEntity<?> confirmRead(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.confirmRead(users.requireCurrentUser(), id, request)); }

    @PostMapping("/sessions/{sessionId}/cancel")
    public ResponseEntity<?> cancelSession(@PathVariable UUID sessionId, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.cancelSession(users.requireCurrentUser(), sessionId, request)); }

    @PostMapping("/sessions/{sessionId}/repeat")
    public ResponseEntity<?> repeatSession(@PathVariable UUID sessionId, @RequestBody RepeatSessionRequest request) { return ResponseEntity.ok(activities.repeatSession(users.requireCurrentUser(), sessionId, request)); }

    @PostMapping("/sessions/{sessionId}/trainer")
    public ResponseEntity<?> changeTrainer(@PathVariable UUID sessionId, @RequestBody TrainingActivityService.ChangeTrainerRequest request) { return ResponseEntity.ok(activities.changeTrainer(users.requireCurrentUser(), sessionId, request)); }

    @PutMapping("/sessions/{sessionId}")
    public ResponseEntity<?> updateSession(@PathVariable UUID sessionId, @RequestBody SessionUpdateRequest request) { return ResponseEntity.ok(activities.updateSession(users.requireCurrentUser(), sessionId, request)); }

    @PostMapping("/activities/{id}/content-exemptions")
    public ResponseEntity<?> contentExemptions(@PathVariable UUID id, @RequestBody TrainingActivityService.ExemptionRequest request) { return ResponseEntity.ok(activities.setContentExemptions(users.requireCurrentUser(), id, request)); }

    @PostMapping("/activities/{id}/reopen-content")
    public ResponseEntity<?> reopenContent(@PathVariable UUID id, @RequestBody CommandRequest request) { return ResponseEntity.ok(activities.reopenContent(users.requireCurrentUser(), id, request)); }

    @GetMapping("/people/groups")
    public ResponseEntity<?> peopleGroups(@RequestParam String by) {
        return ResponseEntity.ok(Map.of("data", activities.peopleGroups(users.requireCurrentUser(), by)));
    }

    @GetMapping("/people/in-groups")
    public ResponseEntity<?> peopleInGroups(@RequestParam String by, @RequestParam List<String> names) {
        return ResponseEntity.ok(Map.of("data", activities.peopleInGroups(users.requireCurrentUser(), by, names)));
    }

    @GetMapping("/people")
    public ResponseEntity<?> people(@RequestParam(required = false) String search, @RequestParam(defaultValue = "20") int limit, @RequestParam(required = false) String unit) {
        return ResponseEntity.ok(Map.of("data", activities.people(users.requireCurrentUser(), search, limit, unit)));
    }

    @GetMapping("/me/approvals")
    public ResponseEntity<?> myApprovals() { return ResponseEntity.ok(Map.of("data", TrainingRows.camel(approvals.myApprovals(users.requireCurrentUser())))); }
}
