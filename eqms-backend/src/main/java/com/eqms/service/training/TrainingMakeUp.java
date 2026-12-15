package com.eqms.service.training;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.UUID;

/**
 * A supplementary activity holds make-up training (the person was absent: the same training, later) and retraining (the person failed), and one activity may hold both. The forms
 * say "Đào tạo lại" only of the second (owner 2026-12-15, Q11).
 */
final class TrainingMakeUp {

    /**
     * Whether this person of a supplementary activity had failed, in the original activity or an earlier supplementary one, the topics of this session. The session of a
     * supplementary activity is one topic "Supplementary training: ..." made of the topics of the session it repeats; when no earlier session has these topics (the organizer
     * changed them), a failure on any session counts.
     */
    static boolean failedBefore(JdbcTemplate jdbc, UUID participantId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            with mine as (
                select p.person_user_id, p.external_name, p.session_id, a.id as activity_id, a.parent_activity_id as root, a.created_at
                  from training_participants p join training_activities a on a.id = p.activity_id where p.id = ?
            ), earlier as (
                select s.id as session_id, a.id = m.activity_id as own
                  from mine m join training_activities a on a.id = m.root or (a.parent_activity_id = m.root and a.created_at < m.created_at and a.status <> 'CANCELLED')
                  join training_sessions s on s.activity_id = a.id
            ), keys as (
                select x.session_id, x.mine,
                       left(regexp_replace(coalesce((select string_agg(regexp_replace(t.topic_text, '^(Supplementary training: )+', ''), '; ' order by regexp_replace(t.topic_text, '^(Supplementary training: )+', '')) from training_session_topics t where t.session_id = x.session_id), ''),
                                           '^(Supplementary training: )+', ''), ?) as topics
                  from (select session_id, false as mine from earlier union all select session_id, true from mine) x
            ), same as (
                select k.session_id from keys k where not k.mine and k.topics = (select topics from keys where mine)
            )
            select exists (
                select 1 from mine m join earlier e on true join training_participants f on f.session_id = e.session_id
                 where f.result = 'FAILED' and (f.person_user_id = m.person_user_id or (m.person_user_id is null and f.external_name = m.external_name))
                   and (e.session_id in (select session_id from same) or not exists (select 1 from same)))
            """, Boolean.class, participantId, 500 - TrainingActivityService.SUPPLEMENTARY_TOPIC_PREFIX.length()));
    }

    private TrainingMakeUp() {
    }
}
