package com.eqms.service.assistant;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The action catalogue of the assistant (plan step 7): one entry for every action that the Workflow Authorization policies decide, read from the live
 * policies every time, so it cannot drift from what the server enforces. An entry says which action, on which record, in which statuses, with which
 * permission, and which relation to the record is needed or forbidden. Read only; it names no person.
 */
@Component
public class AssistantCatalog {

    public record Relation(String code, String name, boolean forbidden) {}

    public record Entry(String moduleKey, String objectType, String actionCode, List<String> statuses, String permissionCode, String permissionName,
                        String matchRule, List<Relation> relations, boolean permissionOnly) {
        public Entry(String moduleKey, String objectType, String actionCode, List<String> statuses, String permissionCode, String permissionName,
                     String matchRule, List<Relation> relations) {
            this(moduleKey, objectType, actionCode, statuses, permissionCode, permissionName, matchRule, relations, false);
        }

        /** The words a question can match: the action, the record, the permission name. */
        public String searchText() {
            return (actionCode + " " + objectType + " " + moduleKey + " " + permissionCode + " " + (permissionName == null ? "" : permissionName)).replace('_', ' ').replace('.', ' ');
        }
    }

    private final JdbcTemplate jdbc;

    public AssistantCatalog(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Active policies that apply to every document type, one entry per (record, action, permission); the statuses of the same rule are merged. */
    public List<Entry> entries() {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select p.id, p.module_key, p.object_type, p.action_code, p.from_status, p.required_permission_code, pm.name as permission_name, p.relation_match_rule,
                   d.code as relation_code, d.display_name as relation_name, coalesce(r.forbidden, false) as forbidden
            from workflow_action_policies p
            left join permissions pm on pm.code = p.required_permission_code
            left join workflow_action_policy_relations r on r.policy_id = p.id and r.active
            left join authorization_relation_definitions d on d.id = r.relation_definition_id
            where p.active and p.document_type_id is null
            order by p.object_type, p.action_code, p.from_status
            """);
        Map<String, Entry> merged = new LinkedHashMap<>();
        Map<String, List<Relation>> relationsOf = new LinkedHashMap<>();
        Map<String, List<String>> statusesOf = new LinkedHashMap<>();
        Map<String, Map<String, Object>> first = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            String key = row.get("object_type") + "|" + row.get("action_code") + "|" + row.get("required_permission_code");
            first.putIfAbsent(key, row);
            List<String> statuses = statusesOf.computeIfAbsent(key, k -> new ArrayList<>());
            String status = String.valueOf(row.get("from_status"));
            if (!statuses.contains(status)) statuses.add(status);
            if (row.get("relation_code") != null) {
                List<Relation> relations = relationsOf.computeIfAbsent(key, k -> new ArrayList<>());
                Relation relation = new Relation(String.valueOf(row.get("relation_code")), String.valueOf(row.get("relation_name")), Boolean.TRUE.equals(row.get("forbidden")));
                if (!relations.contains(relation)) relations.add(relation);
            }
        }
        first.forEach((key, row) -> merged.put(key, new Entry(String.valueOf(row.get("module_key")), String.valueOf(row.get("object_type")), String.valueOf(row.get("action_code")),
                List.copyOf(statusesOf.get(key)), String.valueOf(row.get("required_permission_code")), (String) row.get("permission_name"), String.valueOf(row.get("relation_match_rule")),
                List.copyOf(relationsOf.getOrDefault(key, List.of())))));
        List<Entry> all = new ArrayList<>(merged.values());
        all.addAll(permissionOnlyEntries());
        return List.copyOf(all);
    }

    /** Permissions that no workflow policy asks for (creating a document, uploading a source...): the action is decided by the permission alone, so the entry has no status or relation. */
    private List<Entry> permissionOnlyEntries() {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select code, name from permissions
            where code not in (select required_permission_code from workflow_action_policies where required_permission_code is not null)
            order by code
            """);
        List<Entry> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String code = String.valueOf(row.get("code"));
            String[] parts = code.split("[.]");
            if (parts.length < 2) continue;
            String action = parts[parts.length - 1].toUpperCase(java.util.Locale.ROOT);
            String object = parts.length == 2 ? parts[0] : String.join("_", java.util.Arrays.copyOfRange(parts, 1, parts.length - 1)).toUpperCase(java.util.Locale.ROOT);
            out.add(new Entry(parts[0].toUpperCase(java.util.Locale.ROOT), object, action, List.of("ANY"), code, (String) row.get("name"), "ANY", List.of(), true));
        }
        return out;
    }

    /** The active Access Profiles: name only (the permission codes of one are read with {@link #permissionCodesOfProfile}). */
    public List<String> activeProfileNames() {
        return jdbc.queryForList("select name from roles where is_active order by length(name) desc, name", String.class);
    }

    /** The permission codes that the permission sets of the named active Access Profile grant. */
    public java.util.Set<String> permissionCodesOfProfile(String profileName) {
        return new java.util.LinkedHashSet<>(jdbc.queryForList("""
            select distinct p.code from roles r
            join access_profile_permission_sets a on a.access_profile_id = r.id
            join permission_set_items i on i.permission_set_id = a.permission_set_id
            join permissions p on p.id = i.permission_id
            where r.name = ? and r.is_active order by p.code
            """, String.class, profileName));
    }

    private static final String GRANTS = """
            select distinct p.code, r.name from roles r
            join access_profile_permission_sets a on a.access_profile_id = r.id
            join permission_set_items i on i.permission_set_id = a.permission_set_id
            join permissions p on p.id = i.permission_id
            where r.is_active
            """;

    /** For each permission the names of the active Access Profiles that grant it. */
    public Map<String, List<String>> profilesByPermission() {
        return grants(GRANTS + " order by r.name");
    }

    /** The same for the Access Profiles of one person only. */
    public Map<String, List<String>> profilesByPermissionOf(java.util.UUID userId) {
        return grants(GRANTS + " and r.id in (select access_profile_id from user_access_profiles where user_id = ?) order by r.name", userId);
    }

    public List<String> profileNamesOf(java.util.UUID userId) {
        return jdbc.queryForList("select r.name from roles r join user_access_profiles u on u.access_profile_id = r.id where u.user_id = ? and r.is_active order by r.name",
                String.class, userId);
    }

    private Map<String, List<String>> grants(String sql, Object... args) {
        Map<String, List<String>> out = new LinkedHashMap<>();
        jdbc.query(sql, row -> {
            out.computeIfAbsent(row.getString(1), code -> new ArrayList<>()).add(row.getString(2));
        }, args);
        return out;
    }

    /** The Access Profiles (active) whose permission sets grant the permission, by name. */
    public List<String> profilesGranting(String permissionCode) {
        return jdbc.queryForList("""
            select distinct r.name from roles r
            join access_profile_permission_sets a on a.access_profile_id = r.id
            join permission_set_items i on i.permission_set_id = a.permission_set_id
            join permissions p on p.id = i.permission_id
            where p.code = ? and r.is_active order by r.name
            """, String.class, permissionCode);
    }
}
