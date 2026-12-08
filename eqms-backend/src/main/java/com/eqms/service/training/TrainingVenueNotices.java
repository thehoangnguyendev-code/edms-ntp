package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The e-mails to the people who prepare the training room (SOP.0003 5.3.6, DEC-TRAINING-2026-12-06-01). They are named in Training Properties. A session needs a room when it is held on
 * site at a named place. They are told when such a session is notified, when its day or place changes, and when the room is no longer needed (the session or the training is cancelled,
 * or the session moved online); each change once. The one method {@link #sync} compares every session with what was last said, so each caller only says that something may have changed.
 */
@Service
public class TrainingVenueNotices {
    private final JdbcTemplate jdbc;
    private final TrainingStore store;
    private final TrainingNotifier notifier;
    private final UserAccountRepository users;

    public TrainingVenueNotices(JdbcTemplate jdbc, TrainingStore store, TrainingNotifier notifier, UserAccountRepository users) {
        this.jdbc = jdbc;
        this.store = store;
        this.notifier = notifier;
        this.users = users;
    }

    /**
     * @param notifying true when the training is being notified: only then is a room asked for the first time (before that nothing is decided)
     */
    public void sync(UserAccount actor, UUID activityId, boolean notifying) {
        List<UserAccount> contacts = new ArrayList<>();
        for (UUID id : jdbc.queryForList("select user_id from training_venue_contacts", UUID.class)) {
            users.findById(id).filter(u -> u.getStatus() == UserStatus.Active).ifPresent(contacts::add);
        }
        if (contacts.isEmpty()) return;
        Map<String, Object> activity = jdbc.queryForMap("select status, training_number from training_activities where id = ?", activityId);
        boolean activityCancelled = "CANCELLED".equals(activity.get("status"));
        List<String> sent = new ArrayList<>();
        for (Map<String, Object> s : jdbc.queryForList("""
                select s.id, s.session_no, s.status, s.method, s.location_type, s.venue, s.scheduled_on, n.session_id as told, n.told_on, n.told_venue,
                       (select t.topic_text from training_session_topics t where t.session_id = s.id order by t.id limit 1) as topic,
                       (select count(*) from training_participants p where p.session_id = s.id and p.planned_absence is null) as people,
                       coalesce(u.full_name, s.external_trainer_name) as trainer
                  from training_sessions s
                  left join training_venue_notices n on n.session_id = s.id
                  left join app_users u on u.id = s.trainer_user_id
                 where s.activity_id = ? order by s.session_no
                """, activityId)) {
            UUID sessionId = (UUID) s.get("id");
            String venue = s.get("venue") == null ? "" : String.valueOf(s.get("venue")).trim();
            boolean needsRoom = !activityCancelled && !"CANCELLED".equals(s.get("status")) && !"ONLINE".equals(s.get("location_type"))
                    && !"SELF_READING".equals(s.get("method")) && !venue.isEmpty();
            boolean told = s.get("told") != null;
            String day = day(s.get("scheduled_on"));
            String oldDay = day(s.get("told_on"));
            String oldVenue = s.get("told_venue") == null ? "" : String.valueOf(s.get("told_venue"));
            String event;
            if (!told) {
                if (!notifying || !needsRoom || !"PLANNED".equals(s.get("status"))) continue;
                event = "TRAINING_VENUE_REQUESTED";
            } else if (!needsRoom) {
                event = "TRAINING_VENUE_RELEASED";
            } else if (!Objects.equals(day, oldDay) || !venue.equals(oldVenue)) {
                event = "TRAINING_VENUE_CHANGED";
            } else {
                continue;
            }
            Map<String, String> vars = new LinkedHashMap<>();
            vars.put("sessionNo", String.valueOf(s.get("session_no")));
            vars.put("sessionTopic", s.get("topic") == null ? "" : String.valueOf(s.get("topic")));
            vars.put("sessionDate", day);
            vars.put("oldDate", oldDay);
            // a released room is the one that was asked for, also when the session has none any more
            vars.put("venue", "TRAINING_VENUE_RELEASED".equals(event) ? oldVenue : venue);
            vars.put("oldVenue", oldVenue);
            vars.put("traineeCount", String.valueOf(s.get("people")));
            vars.put("trainerName", s.get("trainer") == null ? "-" : String.valueOf(s.get("trainer")));
            vars.put("changedBy", actor == null || actor.getFullName() == null ? "-" : actor.getFullName());
            String number = String.valueOf(activity.get("training_number"));
            String title = "TRAINING_VENUE_REQUESTED".equals(event) ? "Training: prepare the room"
                    : "TRAINING_VENUE_CHANGED".equals(event) ? "Training: the room booking changed" : "Training: the room is no longer needed";
            String message = "Session " + s.get("session_no") + " of " + number + ": " + vars.get("sessionDate") + ", " + vars.get("venue") + ".";
            // the codes are written out so that the registry check finds what the module raises
            switch (event) {
                case "TRAINING_VENUE_REQUESTED" -> tell(contacts, actor, "TRAINING_VENUE_REQUESTED", title, message, activityId, vars);
                case "TRAINING_VENUE_CHANGED" -> tell(contacts, actor, "TRAINING_VENUE_CHANGED", title, message, activityId, vars);
                default -> tell(contacts, actor, "TRAINING_VENUE_RELEASED", title, message, activityId, vars);
            }
            if ("TRAINING_VENUE_RELEASED".equals(event)) {
                jdbc.update("delete from training_venue_notices where session_id = ?", sessionId);
            } else {
                jdbc.update("""
                    insert into training_venue_notices(session_id, told_on, told_venue) values (?,?,?)
                    on conflict (session_id) do update set told_on = excluded.told_on, told_venue = excluded.told_venue, told_at = now()
                    """, sessionId, s.get("scheduled_on"), venue);
            }
            sent.add("Session " + s.get("session_no") + ": " + ("TRAINING_VENUE_REQUESTED".equals(event) ? "room asked for" : "TRAINING_VENUE_CHANGED".equals(event) ? "change told" : "room released"));
        }
        if (sent.isEmpty()) return;
        String names = String.join(", ", contacts.stream().map(UserAccount::getFullName).toList());
        store.auditActivity(actor, store.activity(activityId).orElseThrow(), "TRAINING_VENUE_NOTICE_SENT", null, null, "Room preparation e-mail: " + String.join("; ", sent),
                List.of(new AuditTrailChangeResponse("Room Preparation E-mail Sent To", null, names)));
    }

    /** Never to the person who acts: they know what they did. */
    private void tell(List<UserAccount> contacts, UserAccount actor, String event, String title, String message, UUID activityId, Map<String, String> vars) {
        for (UserAccount contact : contacts) {
            if (actor != null && contact.getId().equals(actor.getId())) continue;
            notifier.sendWith(event, contact, actor, title, message, "TRAINING_ACTIVITY", activityId, vars);
        }
    }

    private static String day(Object value) {
        if (value == null) return "the day is not announced yet";
        LocalDate date = value instanceof java.sql.Date sql ? sql.toLocalDate() : LocalDate.parse(String.valueOf(value));
        return DateTimeFormatUtils.display(date);
    }
}
