package com.eqms.service.assistant;

import com.eqms.dto.navigation.NavigationItemResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.NavigationService;
import com.eqms.service.PermissionEvaluationService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * What has to be there before an action works (plan 9.4): the Document Type, the department, the saved approver... Written by hand in
 * assistant/prerequisites.json from the checks of the server, each step naming the method that checks it. An action without an entry has no steps, and
 * the assistant says so; it never guesses one. A screen is linked only when it is in the menu of the person who asks (plan 9.3).
 */
@Component
public class AssistantPrerequisites {

    /** path: null when the person cannot open the screen. nothingSetUp: the server has none of what the step asks for. */
    public record Step(String text, List<String> screen, String path, boolean nothingSetUp) {}

    record Definition(String text, String page, String count, List<String> source) {}

    record Entry(String permission, List<Definition> steps) {}

    static final List<Entry> ENTRIES = read();

    private static final Map<String, List<Definition>> BY_PERMISSION = ENTRIES.stream().collect(Collectors.toMap(Entry::permission, Entry::steps));

    /** The counts a step may name. Fixed statements: nothing from the file or the question goes into SQL. */
    static final Map<String, String> COUNTS = Map.of(
            "documentType", "select count(*) from document_types where is_active",
            "onlineRecordType", "select count(*) from document_types where is_active and allows_online_records",
            "businessUnit", "select count(*) from business_units where is_active",
            "department", "select count(*) from departments where is_active",
            "position", "select count(*) from positions where is_active",
            "jobRole", "select count(*) from training_job_roles where is_active");

    private final JdbcTemplate jdbc;
    private final NavigationService navigation;
    private final PermissionEvaluationService permissions;

    public AssistantPrerequisites(JdbcTemplate jdbc, NavigationService navigation, PermissionEvaluationService permissions) {
        this.jdbc = jdbc;
        this.navigation = navigation;
        this.permissions = permissions;
    }

    private static List<Entry> read() {
        try (InputStream file = AssistantPrerequisites.class.getResourceAsStream("/assistant/prerequisites.json")) {
            if (file == null) throw new IllegalStateException("assistant/prerequisites.json is missing");
            return new ObjectMapper().readValue(file, new TypeReference<List<Entry>>() {});
        } catch (IOException unreadable) {
            throw new UncheckedIOException(unreadable);
        }
    }

    /** The steps for each of the permissions that has an entry, for this person. */
    public Map<String, List<Step>> stepsFor(UserAccount asker, List<String> permissionCodes) {
        Map<String, List<Step>> out = new HashMap<>();
        if (permissionCodes.stream().noneMatch(BY_PERMISSION::containsKey)) return out;
        record Screen(List<String> trail, String path) {}
        Map<String, Screen> screens = new HashMap<>();
        new Object() {
            void collect(List<NavigationItemResponse> items, List<String> trail) {
                if (items == null) return;
                for (NavigationItemResponse item : items) {
                    List<String> here = new ArrayList<>(trail);
                    here.add(item.label());
                    if (item.path() != null) screens.put(item.id(), new Screen(List.copyOf(here), item.path()));
                    collect(item.children(), here);
                }
            }
        }.collect(navigation.getNavigation(asker, permissions.getPermissionCodes(asker)), List.of());
        Map<String, Boolean> empty = new HashMap<>();
        for (String code : permissionCodes) {
            List<Definition> definitions = BY_PERMISSION.get(code);
            if (definitions == null) continue;
            out.put(code, definitions.stream().map(d -> {
                Screen screen = d.page() == null ? null : screens.get(d.page());
                boolean none = d.count() != null && empty.computeIfAbsent(d.count(), name -> {
                    Integer found = jdbc.queryForObject(COUNTS.get(name), Integer.class);
                    return found == null || found == 0;
                });
                return new Step(d.text(), screen == null ? List.of() : screen.trail(), screen == null ? null : screen.path(), none);
            }).toList());
        }
        return out;
    }
}
