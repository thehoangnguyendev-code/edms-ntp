-- every permission and the standard Access Profiles (V959, V966, V983, V1018) that give it
select p.code || ' | ' || coalesce(string_agg(distinct r.code, ', ' order by r.code), '-') as line
from permissions p
left join permission_set_items i on i.permission_id = p.id
left join permission_sets s on s.id = i.permission_set_id and s.active
left join access_profile_permission_sets a on a.permission_set_id = s.id
left join roles r on r.id = a.access_profile_id and r.code in ('ADMINISTRATOR','AP_AUDITOR','AP_BACKUP_OP','AP_BASE','AP_HEAD_OF_QA_SIGNATURE','AP_DC_APPROVER','AP_DC_AUTHOR','AP_DC_COAUTHOR','AP_DC_DCO','AP_DC_REVIEWER','AP_DC_VIEWER','AP_PRODUCTION_MANAGER','AP_QA_MANAGER','AP_QA_TRAINING','AP_QM','AP_RPT_APPROVER','AP_RPT_AUTHOR','AP_TR_COORD','AP_TR_HEAD','AP_TR_TRAINER')
group by p.code
order by 1
