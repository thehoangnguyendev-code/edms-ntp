package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.assistant.AssistantService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The assistant: explains what is needed to do something, for the person who asks (security.assistant.use). Read only; it never acts. */
@RestController
@RequestMapping("/assistant")
public class AssistantController {
    public record AskRequest(String question) {}

    private final AssistantService service;
    private final CurrentUserService currentUserService;

    public AssistantController(AssistantService service, CurrentUserService currentUserService) {
        this.service = service;
        this.currentUserService = currentUserService;
    }

    @PostMapping("/ask")
    public ResponseEntity<AssistantService.Answer> ask(@RequestBody AskRequest request) {
        return ResponseEntity.ok(service.ask(currentUserService.requireCurrentUser(), request == null ? null : request.question()));
    }
}
