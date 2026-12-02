package com.eqms.controller.training;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.training.TrainingImpactService;
import com.eqms.service.training.TrainingImpactService.AssessRequest;
import com.eqms.service.training.TrainingRequiredListService;
import com.eqms.service.training.TrainingRetentionService;
import com.eqms.service.training.TrainingSuspensionService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** The follow-up of SOP.0003 that the people have to see: work suspended after a failed assessment, how long records are kept, and the effect of a new document on the matrix. */
@RestController
@RequestMapping("/training")
public class TrainingFollowUpController {
    private final TrainingSuspensionService suspensions;
    private final TrainingRetentionService retention;
    private final TrainingImpactService impacts;
    private final TrainingRequiredListService requiredList;
    private final CurrentUserService users;

    public TrainingFollowUpController(TrainingSuspensionService suspensions, TrainingRetentionService retention, TrainingImpactService impacts, TrainingRequiredListService requiredList, CurrentUserService users) {
        this.suspensions = suspensions;
        this.retention = retention;
        this.impacts = impacts;
        this.requiredList = requiredList;
        this.users = users;
    }

    @GetMapping("/compliance/suspensions")
    public ResponseEntity<?> suspensions(@RequestParam(required = false) UUID departmentId, @RequestParam(required = false) String status, @RequestParam(required = false) String search,
                                         @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
                                         @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(suspensions.list(users.requireCurrentUser(), departmentId, status, search, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/compliance/retention")
    public ResponseEntity<?> retention(@RequestParam(required = false) UUID departmentId, @RequestParam(required = false) String state, @RequestParam(required = false) String search,
                                       @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
                                       @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(retention.list(users.requireCurrentUser(), departmentId, state, search, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/document-impact-assessments")
    public ResponseEntity<?> documentImpactAssessments(@RequestParam(required = false) UUID departmentId, @RequestParam(required = false) String status, @RequestParam(required = false) String activityStatus, @RequestParam(required = false) String search,
                                               @RequestParam(defaultValue = "false") boolean waitingForMe, @RequestParam(required = false) String needs,
                                               @RequestParam(defaultValue = "false") boolean allDepartments,
                                               @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
                                               @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(impacts.list(users.requireCurrentUser(), departmentId, allDepartments, status, activityStatus, search, waitingForMe, needs, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/document-impact-assessments/summary")
    public ResponseEntity<?> documentImpactAssessmentsSummary(@RequestParam(required = false) UUID departmentId) { return ResponseEntity.ok(impacts.summary(users.requireCurrentUser(), departmentId)); }

    /** One line of the queue: a department of the Distribution List of a document. {@code id} is the id of the line. */
    @GetMapping("/impact-lines/{id}")
    public ResponseEntity<?> impactContext(@PathVariable UUID id) { return ResponseEntity.ok(impacts.context(users.requireCurrentUser(), id)); }

    /** The detail screen of one line: only for the own department, or for a person who may see all departments (the list shows the others read only). */
    @GetMapping("/impact-lines/{id}/detail")
    public ResponseEntity<?> impactDetail(@PathVariable UUID id) { return ResponseEntity.ok(impacts.detail(users.requireCurrentUser(), id)); }

    @GetMapping("/impact-lines/{id}/assessments")
    public ResponseEntity<?> impactAssessments(@PathVariable UUID id, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(impacts.assessments(users.requireCurrentUser(), id, page, limit));
    }

    /** The list of people that an assessment replaced. */
    @GetMapping("/impact-lines/{id}/assessments/{assessmentId}/people")
    public ResponseEntity<?> impactAssessmentPeople(@PathVariable UUID id, @PathVariable UUID assessmentId) { return ResponseEntity.ok(impacts.assessmentPeople(users.requireCurrentUser(), id, assessmentId)); }

    @GetMapping("/impact-lines/{id}/submissions")
    public ResponseEntity<?> impactSubmissions(@PathVariable UUID id, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(impacts.submissions(users.requireCurrentUser(), id, page, limit));
    }

    @GetMapping("/impact-lines/{id}/submissions/{submissionId}/people")
    public ResponseEntity<?> impactSubmissionPeople(@PathVariable UUID id, @PathVariable UUID submissionId) { return ResponseEntity.ok(impacts.submissionPeople(users.requireCurrentUser(), id, submissionId)); }

    /** The Work Positions of the department that the assessment can name, one page at a time (search, sort and paging by the server). */
    @GetMapping("/impact-lines/{id}/positions")
    public ResponseEntity<?> impactPositions(@PathVariable UUID id, @RequestParam(required = false) String search, @RequestParam(required = false) String sortBy, @RequestParam(required = false) String sortDirection,
                                             @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(impacts.positions(users.requireCurrentUser(), id, search, sortBy, sortDirection, page, limit));
    }

    @PostMapping("/impact-lines/{id}/assessment")
    public ResponseEntity<?> assess(@PathVariable UUID id, @RequestBody AssessRequest request) { return ResponseEntity.ok(impacts.assess(users.requireCurrentUser(), id, request)); }

    public record PeopleRequest(List<UUID> personIds, String reason) {}
    public record RemoveRequest(String reason) {}
    public record SubmitRequest(String signatureToken) {}

    /** The people the department must have trained on the document, and what was sent to Document Control (SOP.0003 5.3.4). */
    @GetMapping("/impact-lines/{id}/required-people")
    public ResponseEntity<?> requiredPeople(@PathVariable UUID id) { return ResponseEntity.ok(requiredList.get(users.requireCurrentUser(), id)); }

    /** The people the department may put on its list: its own people (Quality Assurance also the Head of its Business Unit). */
    @GetMapping("/impact-lines/{id}/eligible-people")
    public ResponseEntity<?> eligiblePeople(@PathVariable UUID id, @RequestParam(required = false) String search, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(requiredList.eligiblePeople(users.requireCurrentUser(), id, search, page, limit));
    }

    @PostMapping("/impact-lines/{id}/required-people")
    public ResponseEntity<?> addRequiredPeople(@PathVariable UUID id, @RequestBody PeopleRequest request) {
        return ResponseEntity.ok(requiredList.add(users.requireCurrentUser(), id, request == null ? null : request.personIds(), request == null ? null : request.reason()));
    }

    @DeleteMapping("/impact-lines/{id}/required-people/{personId}")
    public ResponseEntity<?> removeRequiredPerson(@PathVariable UUID id, @PathVariable UUID personId, @RequestParam(required = false) String reason) {
        return ResponseEntity.ok(requiredList.remove(users.requireCurrentUser(), id, personId, reason));
    }

    @PostMapping("/impact-lines/{id}/required-people/submit")
    public ResponseEntity<?> submitRequiredPeople(@PathVariable UUID id, @RequestBody SubmitRequest request) {
        return ResponseEntity.ok(requiredList.submit(users.requireCurrentUser(), id, request == null ? null : request.signatureToken()));
    }
}
