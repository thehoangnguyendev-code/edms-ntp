package com.eqms.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Who among the people named for a Controlled Copy has not been trained on the document (SOP.0003 5.3.1: a person applies a document only after the training on it).
 * A warning, not a block (owner decision 2026-11-30): the person who requests sees it before signing, and the request is recorded with it in the Audit Trail.
 * The answer comes from the one rule of the training module, training_requirement_state, so this check can never differ from the training screens.
 */
@Service
public class ControlledCopyTrainingCheck {

    private static final Set<String> NOT_TRAINED = Set.of("MISSING", "UPDATE_NEEDED");

    private final JdbcTemplate jdbc;

    public ControlledCopyTrainingCheck(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Whether training was ever required on the document: only then is a person without a record "not trained" (a document without training has no records by nature). */
    boolean documentRequiresTraining(String documentNumber) {
        if (documentNumber == null || documentNumber.isBlank()) return false;
        Boolean required = jdbc.queryForObject("""
                select exists (select 1 from document_revisions dr where dr.document_number = ? and dr.requires_training and dr.status_code in ('EFFECTIVE', 'OBSOLETED'))
                """, Boolean.class, documentNumber);
        return Boolean.TRUE.equals(required);
    }

    /** The people of the list who are not trained, with the reason code (MISSING: never trained; UPDATE_NEEDED: trained on an older revision), in the order they were given. */
    public List<Map<String, Object>> notTrained(String documentNumber, Collection<UUID> userIds) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (userIds == null || userIds.isEmpty() || !documentRequiresTraining(documentNumber)) return out;
        for (UUID userId : new java.util.LinkedHashSet<>(userIds)) {
            if (userId == null) continue;
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    select u.id, u.full_name, u.employee_code, u.department, st.status
                      from app_users u cross join lateral training_requirement_state(u.id, ?, null, false) st
                     where u.id = ?
                    """, documentNumber, userId);
            if (rows.isEmpty()) continue;
            Map<String, Object> row = rows.get(0);
            String status = String.valueOf(row.get("status"));
            if (!NOT_TRAINED.contains(status)) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("userId", String.valueOf(row.get("id")));
            item.put("fullName", row.get("full_name"));
            item.put("employeeCode", row.get("employee_code"));
            item.put("department", row.get("department"));
            item.put("status", status);
            out.add(item);
        }
        return out;
    }

    /** One line for the Audit Trail: who is not trained and how. */
    public static String summary(List<Map<String, Object>> people) {
        List<String> parts = new ArrayList<>();
        for (Map<String, Object> p : people) {
            parts.add(p.get("fullName") + ("UPDATE_NEEDED".equals(p.get("status")) ? " (trained on an older revision)" : " (not trained)"));
        }
        return String.join("; ", parts);
    }
}
