package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.DocumentRecord;
import com.eqms.service.DocumentAuthorizationService;
import com.eqms.service.DocumentDistributionService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** The Distribution List of a document and of its revisions (the departments the document is distributed to). The rules of who may change it are in the service. */
@RestController
@RequestMapping
public class DocumentDistributionController {
    public record DocumentListRequest(List<UUID> departmentIds) {}
    public record RevisionListRequest(List<UUID> departmentIds, String reason) {}
    public record TrainingDaysRequest(Integer days) {}

    private final DocumentDistributionService distribution;
    private final CurrentUserService users;
    private final DocumentAuthorizationService documents;
    @PersistenceContext
    private EntityManager entityManager;

    public DocumentDistributionController(DocumentDistributionService distribution, CurrentUserService users, DocumentAuthorizationService documents) {
        this.distribution = distribution;
        this.users = users;
        this.documents = documents;
    }

    @GetMapping("/documents/{documentId}/distribution")
    public ResponseEntity<?> forDocument(@PathVariable UUID documentId) {
        return ResponseEntity.ok(distribution.forDocument(users.requireCurrentUser(), documentId));
    }

    /** Sets the list a document without a revision carries (its first draft, or the next revision). */
    @PutMapping("/documents/{documentId}/distribution")
    @Transactional
    public ResponseEntity<?> replaceForDocument(@PathVariable UUID documentId, @RequestBody DocumentListRequest request) {
        var actor = users.requireCurrentUser();
        DocumentRecord document = entityManager.find(DocumentRecord.class, documentId);
        if (document == null) return ResponseEntity.notFound().build();
        // only a person who holds the permission to manage the Distribution List changes it (not the Author of the draft)
        if (!documents.canManageDistributionList(actor)) {
            throw new AccessDeniedException("The Distribution List of this document cannot be changed by this user.");
        }
        distribution.replaceForDocument(actor, document, request == null ? List.of() : request.departmentIds());
        return ResponseEntity.ok(distribution.forDocument(actor, documentId));
    }

    /** The number of days of the training of a document that has no revision yet (null: the default of Training Properties). */
    @PutMapping("/documents/{documentId}/distribution/training-days")
    public ResponseEntity<?> trainingDaysForDocument(@PathVariable UUID documentId, @RequestBody TrainingDaysRequest request) {
        return ResponseEntity.ok(distribution.setTrainingDays(users.requireCurrentUser(), documentId, null, request == null ? null : request.days()));
    }

    @PutMapping("/revisions/{revisionId}/distribution/training-days")
    public ResponseEntity<?> trainingDaysForRevision(@PathVariable UUID revisionId, @RequestBody TrainingDaysRequest request) {
        return ResponseEntity.ok(distribution.setTrainingDays(users.requireCurrentUser(), null, revisionId, request == null ? null : request.days()));
    }

    @GetMapping("/revisions/{revisionId}/distribution")
    public ResponseEntity<?> forRevision(@PathVariable UUID revisionId) {
        return ResponseEntity.ok(distribution.forRevision(users.requireCurrentUser(), revisionId));
    }

    @PutMapping("/revisions/{revisionId}/distribution")
    public ResponseEntity<?> replaceForRevision(@PathVariable UUID revisionId, @RequestBody RevisionListRequest request) {
        return ResponseEntity.ok(distribution.replaceForRevision(users.requireCurrentUser(), revisionId, request == null ? List.of() : request.departmentIds(), request == null ? null : request.reason()));
    }
}
