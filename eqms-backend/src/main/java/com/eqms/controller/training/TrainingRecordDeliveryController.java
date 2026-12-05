package com.eqms.controller.training;

import com.eqms.auth.CurrentUserService;
import com.eqms.service.training.TrainingRecordDeliveryService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** The personal training record sent to the head of the unit and printed every year (SOP.0003 5.3.10, option B). */
@RestController
@RequestMapping("/training/record-deliveries")
public class TrainingRecordDeliveryController {
    private final TrainingRecordDeliveryService deliveries;
    private final CurrentUserService users;

    public TrainingRecordDeliveryController(TrainingRecordDeliveryService deliveries, CurrentUserService users) {
        this.deliveries = deliveries;
        this.users = users;
    }

    @GetMapping
    public ResponseEntity<?> list(@RequestParam(required = false) String search, @RequestParam(required = false) String kind, @RequestParam(required = false) Integer year,
                                  @RequestParam(defaultValue = "doneAt") String sortBy, @RequestParam(defaultValue = "desc") String sortDirection,
                                  @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(deliveries.page(users.requireCurrentUser(), search, kind, year, sortBy, sortDirection, page, limit));
    }

    @PostMapping("/send-now")
    public ResponseEntity<?> sendNow() { return ResponseEntity.ok(deliveries.sendNow(users.requireCurrentUser())); }
}
