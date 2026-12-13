package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.LinkedHashSet;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Who prepares a draft (owner 2026-12-11): only the person who made it may change and send it. Training Administration hands a draft to another person with a reason; whoever
 * has prepared a record is kept apart from approving it.
 */
@Component
public class TrainingPreparers {
    public static final String NOT_PREPARER = "TRAINING_NOT_PREPARER";

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final UserAccountRepository users;

    public TrainingPreparers(JdbcTemplate jdbc, TrainingAccess access, UserAccountRepository users) {
        this.jdbc = jdbc;
        this.access = access;
        this.users = users;
    }

    /** A record with no preparer (made before preparers were kept) is open to everyone who may prepare. */
    public static boolean isPreparer(UserAccount actor, Object preparedBy) {
        return preparedBy == null || Objects.equals(preparedBy, actor.getId());
    }

    public static void require(UserAccount actor, Object preparedBy) {
        if (!isPreparer(actor, preparedBy)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, NOT_PREPARER);
    }

    public Set<UUID> former(String objectType, UUID objectId) {
        return new LinkedHashSet<>(jdbc.queryForList("select from_user_id from training_preparer_transfers where object_type=? and object_id=? and from_user_id is not null", UUID.class, objectType, objectId));
    }

    public String name(Object userId) {
        return userId == null ? null : users.findById((UUID) userId).map(UserAccount::getFullName).orElse(null);
    }

    /** Checks and records the handover; the caller has checked that the record is a Draft and updates it. {@code canPrepare}: may this person prepare this record. */
    public UserAccount transfer(UserAccount actor, String objectType, UUID objectId, Object from, UUID to, String reason, Predicate<UserAccount> canPrepare) {
        access.require(actor, "training.admin.manage");
        if (reason == null || reason.isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        UserAccount person = to == null ? null : users.findById(to).orElse(null);
        if (person == null || Objects.equals(to, from) || person.getStatus() != UserStatus.Active || !canPrepare.test(person)) {
            throw new IllegalArgumentException("TRAINING_PREPARER_NOT_ELIGIBLE");
        }
        jdbc.update("insert into training_preparer_transfers(object_type, object_id, from_user_id, to_user_id, reason, transferred_by) values (?,?,?,?,?,?)",
                objectType, objectId, from, to, reason.trim(), actor.getId());
        return person;
    }

    /** The people a draft can be handed to, searched and paged here. */
    public Map<String, Object> eligible(UserAccount actor, Object current, String search, int page, int limit, Predicate<UserAccount> canPrepare) {
        access.require(actor, "training.admin.manage");
        String needle = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        List<Map<String, Object>> all = new ArrayList<>();
        for (UserAccount candidate : users.findAll()) {
            if (candidate.getStatus() != UserStatus.Active || Objects.equals(candidate.getId(), current)) continue;
            if (!needle.isEmpty() && !(String.valueOf(candidate.getFullName()).toLowerCase(Locale.ROOT).contains(needle)
                    || String.valueOf(candidate.getUsername()).toLowerCase(Locale.ROOT).contains(needle))) continue;
            if (!canPrepare.test(candidate)) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", candidate.getId());
            row.put("fullName", candidate.getFullName());
            row.put("employeeCode", candidate.getEmployeeCode());
            row.put("department", candidate.getDepartment());
            row.put("position", candidate.getPosition());
            all.add(row);
        }
        all.sort((a, b) -> String.valueOf(a.get("fullName")).compareToIgnoreCase(String.valueOf(b.get("fullName"))));
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        int from = Math.min((safePage - 1) * safeLimit, all.size());
        return Map.of("data", all.subList(from, Math.min(from + safeLimit, all.size())),
                "pagination", Map.of("page", safePage, "limit", safeLimit, "total", all.size(), "totalPages", Math.max(1, (all.size() + safeLimit - 1) / safeLimit)));
    }
}
