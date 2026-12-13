package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.DocumentPeriodicReviewService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

/** The periodic review of a document (SOP.0001 5.3.6): recording it, its history and the plan of the documents that come due. The rules of who may are in the service. */
@RestController
@RequestMapping
public class DocumentPeriodicReviewController {
    private final DocumentPeriodicReviewService reviews;
    private final CurrentUserService users;

    public DocumentPeriodicReviewController(DocumentPeriodicReviewService reviews, CurrentUserService users) {
        this.reviews = reviews;
        this.users = users;
    }

    @GetMapping("/documents/{documentId}/periodic-reviews")
    public ResponseEntity<?> history(@PathVariable UUID documentId) {
        return ResponseEntity.ok(Map.of("data", reviews.history(users.requireCurrentUser(), documentId)));
    }

    @PostMapping("/documents/{documentId}/periodic-reviews")
    public ResponseEntity<?> record(@PathVariable UUID documentId, @RequestBody DocumentPeriodicReviewService.Request request) {
        return ResponseEntity.ok(reviews.record(users.requireCurrentUser(), documentId, request));
    }

    @org.springframework.web.bind.annotation.PutMapping("/documents/{documentId}/review-date")
    public ResponseEntity<?> changeReviewDate(@PathVariable UUID documentId, @RequestBody DocumentPeriodicReviewService.ReviewDateRequest request) {
        return ResponseEntity.ok(reviews.changeReviewDate(users.requireCurrentUser(), documentId, request));
    }
}
