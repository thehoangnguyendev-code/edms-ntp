package com.eqms.service;

import com.eqms.dto.user.PageResponse;
import com.eqms.dto.user.PaginationResponse;
import com.eqms.entity.EmailTemplate;
import com.eqms.repository.EmailTemplateRepository;
import com.eqms.service.NotificationAdministrationService.Query;
import com.eqms.service.NotificationAdministrationService.Row;
import com.eqms.util.ModuleKeys;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.util.StringUtils;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;

import static com.eqms.service.NotificationAdministrationService.*;

/** PostgreSQL projection. Only sources authorized by the controller enter the query. */
final class NotificationDirectory {
    private final NamedParameterJdbcTemplate db;
    private final EmailTemplateRepository emails;
    private final Function<EmailTemplate, String> translation;

    NotificationDirectory(JdbcTemplate jdbc, EmailTemplateRepository emails, Function<EmailTemplate, String> translation) {
        this.db = new NamedParameterJdbcTemplate(jdbc);
        this.emails = emails;
        this.translation = translation;
    }

    private static final String EVENTS = """
        select e.code as id, ch.channel, e.name, e.code, e.description, e.module,
               case when p.id is null then e.priority
                    when nullif(trim(p.priority),'') is null then coalesce(e.priority,'MEDIUM') else p.priority end as priority,
               null::text as type, null::integer as usage_count,
               case when p.id is null then 'DRAFT'
                    when upper(trim(p.status)) = 'DISABLED' then 'INACTIVE'
                    when upper(trim(p.status)) = 'ACTIVE' and not
                        (ch.channel = any(string_to_array(upper(regexp_replace(coalesce(p.enabled_channels,''),'[[:space:]]','','g')),',')))
                        then 'INACTIVE' else upper(trim(p.status)) end as status,
               case when p.id is null then e.updated_at else p.updated_at end as updated,
               ch.channel = 'EMAIL' and e.code not in (:mandatory) as timed, p.send_from_time as send_time,
               0 as source, p.id as policy_id
        from notification_event_definitions e
        left join notification_policies p on p.event_code=e.code
        cross join (values ('IN_APP'),('EMAIL')) ch(channel)
        where ch.channel = any(string_to_array(upper(regexp_replace(e.supported_channels,'[[:space:]]','','g')),','))
        """;

    // Use the existing Java registry to classify message types without loading template bodies.
    private String messages(MapSqlParameterSource params) {
        var types = db.getJdbcTemplate().queryForList("select distinct type from email_templates", String.class);
        var values = new StringJoiner(",");
        for (int i = 0; i < types.size(); i++) {
            String type = types.get(i);
            String note = LegacyMessageEvents.forMessageType(type)
                    .map(e -> "The notification itself is edited as the event " + e.code()
                            + "; this message is used for e-mail to an external address. ").orElse("");
            params.addValue("type" + i, type).addValue("note" + i, note)
                    .addValue("module" + i, moduleOfType(type)).addValue("app" + i, producesInAppNotification(type));
            values.add("(:type" + i + ",:note" + i + ",:module" + i + ",:app" + i + ")");
        }
        if (types.isEmpty()) return "";
        return """
            select t.id::text, ch.channel, t.name, t.type as code,
                   (case when ch.channel='EMAIL' then m.note else 'The in-app text is taken from this e-mail message. ' end)
                     || coalesce(t.description,'') as description,
                   case when ch.channel='IN_APP' then m.module end as module, null::text as priority,
                   t.type, t.usage_count, case upper(trim(t.status)) when 'DISABLED' then 'INACTIVE' else upper(trim(t.status)) end as status,
                   t.updated_date as updated, false as timed, null::text as send_time,
                   case when ch.channel='EMAIL' then 1 else 2 end as source, null::uuid as policy_id
            from email_templates t
            join (values %s) m(type,note,module,in_app) on m.type=t.type
            cross join (values ('EMAIL'),('IN_APP')) ch(channel)
            where ch.channel='EMAIL' or m.in_app
            """.formatted(values);
    }

    PageResponse<Row> list(Query q, boolean events, boolean messages, Instant from, Instant to) {
        int page = Math.max(1, q.page()), limit = Math.max(1, q.limit());
        var params = new MapSqlParameterSource("limit", limit).addValue("offset", (long)(page - 1) * limit);
        var sources = new StringJoiner(" union all ");
        if (events) {
            params.addValue("mandatory", NotificationMandatoryEvents.all());
            sources.add(EVENTS);
        }
        if (messages) {
            String sql = messages(params);
            if (!sql.isEmpty()) sources.add(sql);
        }
        if (sources.length() == 0) return new PageResponse<>(List.of(), new PaginationResponse(page, limit, 0, 1));
        String order = ordering(q);
        String sql = "with directory as (" + sources + "), matched as materialized (select * from directory where "
                + filters(q, params, from, to, events) + "), selected as materialized (select * from matched order by "
                + order + " limit :limit offset :offset) "
                + "select s.*, totals.n, " + (events ? "coalesce(s.usage_count, counts.sent, 0)" : "usage_count") + " as sent, "
                + (events ? "wording.state" : "null::text") + " as translation "
                + "from (select count(*) as n from matched) totals left join selected s on true "
                + (events ? COUNTS + TRANSLATION_JOIN : "") + " order by " + order;
        List<Row> rows = new ArrayList<>();
        long total = db.query(sql, params, rs -> {
            long n = 0;
            while (rs.next()) {
                n = rs.getLong("n");
                if (rs.getString("id") == null) continue;
                boolean timed = rs.getBoolean("timed");
                Timestamp updated = rs.getTimestamp("updated");
                rows.add(new Row(rs.getString("id"), rs.getString("channel"), rs.getString("name"), rs.getString("code"),
                        rs.getString("description"), rs.getString("module"), rs.getString("priority"), rs.getString("type"),
                        rs.getInt("sent"), rs.getString("status"), updated == null ? null : updated.toInstant(),
                        rs.getString("translation"), timed, timed ? rs.getString("send_time") : null));
            }
            return n;
        });
        if (messages) translateMessages(rows);
        return new PageResponse<>(rows, new PaginationResponse(page, limit, total, Math.max(1, (int)Math.ceil((double)total / limit))));
    }

    private void translateMessages(List<Row> rows) {
        var ids = rows.stream().filter(r -> r.type() != null).map(r -> UUID.fromString(r.id())).distinct().toList();
        if (ids.isEmpty()) return;
        var states = new HashMap<String, String>();
        emails.findAllById(ids).forEach(t -> states.put(t.getId().toString(), translation.apply(t)));
        rows.replaceAll(r -> r.type() == null ? r : new Row(r.id(), r.channel(), r.name(), r.code(), r.description(),
                r.module(), r.priority(), r.type(), r.sent(), r.status(), r.updatedAt(), states.get(r.id()), false, null));
    }

    // Count only the event codes on this page. No user/recipient/status restriction was applied in the original counters.
    private static final String COUNTS = """
        left join (
            select u.type as event_key, 'IN_APP' as medium, count(*) as sent
            from user_notifications u
            where u.type in (select code from selected where source=0 and channel='IN_APP')
            group by u.type
            union all
            select o.event_code, 'EMAIL', count(*)
            from notification_email_outbox o
            where o.event_code in (select code from selected where source=0 and channel='EMAIL')
            group by o.event_code
        ) counts on s.source=0 and counts.event_key=s.code and counts.medium=s.channel
        """;
    private static final String TRANSLATION_JOIN = """
        left join lateral (
            select case when t.id is null then 'NOT_TRANSLATED' when t.base_version_id=v.id then 'TRANSLATED'
                        else 'OUTDATED' end as state
            from notification_template_versions v
            left join notification_template_translations t on t.policy_id=v.policy_id and t.channel=v.channel
                and t.language='vi' and t.status='ACTIVE'
            where v.policy_id=s.policy_id and v.channel=s.channel and v.status='ACTIVE'
            limit 1
        ) wording on true
        """;

    private static String filters(Query q, MapSqlParameterSource params, Instant from, Instant to, boolean events) {
        var where = new StringJoiner(" and ").add("true");
        if (StringUtils.hasText(q.channel())) {
            where.add("channel=:channel");
            params.addValue("channel", q.channel().trim().toUpperCase(Locale.ROOT));
        }
        if (StringUtils.hasText(q.status())) {
            where.add("status=:status");
            params.addValue("status", statusKey(q.status()));
        }
        if (StringUtils.hasText(q.module())) {
            where.add("regexp_replace(lower(module),'[[:space:]_.-]+','','g') in (:modules)");
            params.addValue("modules", ModuleKeys.compactSpellingsOf(q.module()));
        }
        if (StringUtils.hasText(q.type())) {
            where.add("lower(type)=lower(:kind)");
            params.addValue("kind", q.type());
        }
        if (StringUtils.hasText(q.priority())) {
            where.add("upper(priority)=upper(:priority)");
            params.addValue("priority", q.priority().trim());
        }
        if (from != null) {
            where.add("updated>=:startDate");
            params.addValue("startDate", Timestamp.from(from));
        }
        if (to != null) {
            where.add("updated<=:endDate");
            params.addValue("endDate", Timestamp.from(to));
        }
        if (StringUtils.hasText(q.search())) {
            where.add("""
                strpos(lower(concat_ws(' ',coalesce(name,''),coalesce(code,''),coalesce(description,''),
                    case when channel='IN_APP' then 'in-app' else 'email' end,coalesce(status,''))),:needle)>0
                """);
            params.addValue("needle", q.search().trim().toLowerCase(Locale.ROOT));
        }
        switch (normalized(q.sendTime())) {
            case "CONFIGURABLE" -> where.add("timed");
            case "NOT_CONFIGURABLE" -> where.add("not timed");
            case "TIME_SET" -> where.add("timed and nullif(trim(send_time),'') is not null");
        }
        String usage = normalized(q.usage());
        if (usage.equals("SENT") || usage.equals("NEVER_SENT")) {
            String sent = events ? """
                case when source<>0 then usage_count>0
                     when channel='IN_APP' then code in (select type from user_notifications where type is not null)
                     else code in (select event_code from notification_email_outbox where event_code is not null) end
                """ : "usage_count>0";
            where.add((usage.equals("SENT") ? "" : "not ") + "(" + sent + ")");
        }
        return where.toString();
    }

    private static String normalized(String s) {
        return s == null ? "" : s.trim().toUpperCase(Locale.ROOT);
    }

    private static String ordering(Query q) {
        String dir = "desc".equalsIgnoreCase(q.sortDirection()) ? " desc" : " asc";
        String primary = switch (Objects.toString(q.sortBy(), "")) {
            case "channel" -> "channel";
            case "status" -> "status";
            case "updatedAt" -> "coalesce(updated, timestamptz 'epoch')";
            case "priority" -> "case when priority is null then 0 when upper(trim(priority))='LOW' then 1 "
                    + "when upper(trim(priority))='HIGH' then 3 when upper(trim(priority))='CRITICAL' then 4 else 2 end";
            case "category" -> "lower(coalesce(module,type,'')) collate \"C\"";
            default -> "";
        };
        // Equal keys retain the original source order and the in-app row precedes the email row of the same event.
        return (primary.isEmpty() ? "" : primary + dir + ", ") + "lower(name) collate \"C\"" + dir
                + ", source, lower(module) collate \"C\", code, channel desc, id";
    }
}
