package com.eqms.controller.training;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.training.TrainingPeopleChoiceService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** The search for people used by the screens that let a person choose people (the people trained on paper, the recipients of a scheduled report). It writes nothing. */
@RestController
@RequestMapping("/training")
public class TrainingPeopleChoiceController {
    private final TrainingPeopleChoiceService choice;
    private final CurrentUserService users;

    public TrainingPeopleChoiceController(TrainingPeopleChoiceService choice, CurrentUserService users) {
        this.choice = choice;
        this.users = users;
    }

    @GetMapping("/proposal-people")
    public ResponseEntity<?> people(@RequestParam(required = false) String search, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(Map.of("data", choice.people(users.requireCurrentUser(), search, limit)));
    }

    @GetMapping("/proposal-people/paged")
    public ResponseEntity<?> queryPeople(@RequestParam(required = false) String search,
            @RequestParam(required = false) String businessUnit, @RequestParam(required = false) String department,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(choice.queryPeople(users.requireCurrentUser(), search, businessUnit, department, page, limit));
    }

    @GetMapping("/proposal-people/groups")
    public ResponseEntity<?> groups(@RequestParam String by) { return ResponseEntity.ok(Map.of("data", choice.groups(users.requireCurrentUser(), by))); }

    @GetMapping("/proposal-people/in-groups")
    public ResponseEntity<?> inGroups(@RequestParam String by, @RequestParam List<String> names) {
        return ResponseEntity.ok(Map.of("data", choice.inGroups(users.requireCurrentUser(), by, names)));
    }
}
