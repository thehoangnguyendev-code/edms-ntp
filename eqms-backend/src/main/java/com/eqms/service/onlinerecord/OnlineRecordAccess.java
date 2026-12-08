package com.eqms.service.onlinerecord;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** Who is named on an online record: kept apart from the record service so that the menu needs only this. */
@Component
public class OnlineRecordAccess {
    private final JdbcTemplate jdbc;

    public OnlineRecordAccess(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Named on a record to update it or to sign it (or, on an older record, as the approver the document named): such a person is offered the menu without holding a record permission. */
    public boolean isNamed(UUID userId) {
        if (userId == null) return false;
        Boolean named = jdbc.queryForObject("""
                select exists (select 1 from online_record_updaters where user_id = ?)
                    or exists (select 1 from online_record_chain_steps where user_id = ?)
                    or exists (select 1 from online_record_settings where approver_user_id = ?)
                """, Boolean.class, userId, userId, userId);
        return Boolean.TRUE.equals(named);
    }
}
