package com.eqms.service.training;

import com.eqms.entity.UserAccount;

/** SQL pieces for "the people of a department" where the department is told by its name. */
final class TrainingPeople {
    private TrainingPeople() {}

    /** True when the person holds a senior management Position (a hidden Work Position of one holder). */
    static final String HOLDS_SENIOR = "exists (select 1 from training_job_roles sr where sr.holder_user_id = %s and sr.senior_management and sr.is_active)";

    /**
     * What a list adds to leave out the people of senior management when the viewer may not see them (permission {@code training.senior_status.view}); the viewer is always shown to themselves.
     * Empty when the viewer may. The actor id is a UUID, so it is written into the text, not sent as a parameter.
     */
    static String withoutSenior(String personIdExpression, UserAccount actor, boolean permitted) {
        if (permitted) return "";
        String self = actor == null || actor.getId() == null ? "" : personIdExpression + " = '" + actor.getId() + "'::uuid or ";
        return " and (" + self + "not " + HOLDS_SENIOR.formatted(personIdExpression) + ")";
    }

    /**
     * The people whose account names the department, and the people of senior management whose account names none but who are kept under it (the QA department of Training Properties,
     * DEC-TRAINING-2026-12-12-01). Takes the department name twice; the person is {@code u}.
     */
    static final String IN_DEPARTMENT_NAMED = "(lower(trim(u.department)) = lower(trim(?)) or (nullif(trim(u.department), '') is null and exists (select 1 from training_person_positions hp"
            + " join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id = u.id join departments hd on hd.id = hr.department_id"
            + " where hp.person_user_id = u.id and lower(trim(hd.name)) = lower(trim(?)))))";

    /** The same for a department joined as {@code d}: the person is {@code u}, the department {@code d}. */
    static final String IN_DEPARTMENT_JOINED = "(lower(trim(d.name)) = lower(trim(u.department)) or (nullif(trim(u.department), '') is null and exists (select 1 from training_person_positions hp"
            + " join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id = u.id where hp.person_user_id = u.id and hr.department_id = d.id)))";
}
