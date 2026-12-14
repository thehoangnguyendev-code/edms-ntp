-- DEC-TRAINING-2026-12-14-01 (SOP.0003 5.3.2, APD.0011 "Annual training required"):
--   * a row marked Yes falls due twelve months after the last training of the person (before: after the review cycle of the document);
--   * a SOP also falls due, whatever the mark says, when an approved periodic training requirement (APD.0118) has it and the person was not trained on it
--     since the day of the approval;
--   * a row marked No does not fall due by time alone.
-- MISSING and UPDATE_NEEDED are unchanged and still come first. Forward-only.

CREATE OR REPLACE FUNCTION training_periodic_requirement_due(p_person uuid, p_document_number text, p_since date)
RETURNS TABLE(request_no text, approved_on date)
LANGUAGE sql STABLE AS $$
    SELECT r.request_no::text, (r.approved_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      FROM documents d
      JOIN training_requirement_lines l ON l.document_id = d.id
      JOIN training_requirements r ON r.id = l.requirement_id AND r.kind = 'SOP_PERIODIC' AND r.status = 'EFFECTIVE'
     WHERE d.document_number = p_document_number
       AND (r.approved_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date > p_since
       -- a requirement of the whole plant concerns everybody; one of a department concerns the people of that department
       AND (r.plant_wide OR EXISTS (SELECT 1 FROM departments dep JOIN app_users u ON lower(btrim(u.department)) = lower(btrim(dep.name))
                                     WHERE dep.id = r.department_id AND u.id = p_person))
     ORDER BY r.approved_at DESC, r.request_no
     LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.training_requirement_state(p_person uuid, p_document_number text, p_topic text, p_annual boolean)
 RETURNS TABLE(status text, last_done date, last_revision text, required_revision text, period_months integer)
 LANGUAGE sql
 STABLE
AS $function$
    WITH doc AS (
        SELECT d.id FROM documents d WHERE p_document_number IS NOT NULL AND d.document_number = p_document_number LIMIT 1),
    required AS (
        SELECT dr.revision_number FROM document_revisions dr JOIN doc ON dr.document_id = doc.id
         WHERE dr.status_code IN ('EFFECTIVE', 'OBSOLETED') AND dr.requires_training
           AND EXISTS (SELECT 1 FROM document_revisions e WHERE e.document_id = doc.id AND e.status_code = 'EFFECTIVE')
         ORDER BY training_revision_key(dr.revision_number) DESC NULLS LAST, dr.effective_date DESC NULLS LAST LIMIT 1),
    records AS (
        SELECT r.completed_on, r.document_revision, r.record_no FROM training_records r
         WHERE r.person_user_id = p_person
           AND NOT EXISTS (SELECT 1 FROM training_record_voids v WHERE v.record_id = r.id)
           AND ((p_document_number IS NOT NULL AND r.document_number = p_document_number)
                OR (p_topic IS NOT NULL AND training_topic_key(r.topic_text) = training_topic_key(p_topic)))),
    latest AS (
        SELECT completed_on, document_revision FROM records ORDER BY completed_on DESC, record_no DESC LIMIT 1),
    covered AS (
        -- a record without a revision (a topic, or old evidence) counts; so does training on a later revision, which happens before that revision is Effective
        SELECT EXISTS (SELECT 1 FROM records x, required q
                        WHERE x.document_revision IS NULL OR x.document_revision = q.revision_number
                           OR training_revision_key(x.document_revision) >= training_revision_key(q.revision_number)) AS yes)
    SELECT CASE
             WHEN (SELECT completed_on FROM latest) IS NULL THEN 'MISSING'
             WHEN EXISTS (SELECT 1 FROM required) AND NOT (SELECT yes FROM covered) THEN 'UPDATE_NEEDED'
             WHEN coalesce(p_annual, false) AND (SELECT completed_on FROM latest) < (current_date - interval '12 months') THEN 'DUE'
             WHEN p_document_number IS NOT NULL AND EXISTS (SELECT 1 FROM training_periodic_requirement_due(p_person, p_document_number, (SELECT completed_on FROM latest))) THEN 'DUE'
             ELSE 'OK'
           END,
           (SELECT completed_on FROM latest),
           (SELECT document_revision FROM latest)::text,
           (SELECT revision_number FROM required)::text,
           12
$function$;
