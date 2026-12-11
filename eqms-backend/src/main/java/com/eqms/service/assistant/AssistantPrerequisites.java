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
 *
 * It also says where an action is done: the screen and the button, from assistant/places.json, and for an action that a permission alone decides, from the
 * buttons of the settings search (navigation/settings-index.json). A screen outside the person's menu is not named.
 */
@Component
public class AssistantPrerequisites {

    /** path: null when the person cannot open the screen. nothingSetUp: the server has none of what the step asks for. */
    public record Step(String text, List<String> screen, String path, boolean nothingSetUp) {}

    /** open: the button is on a record, which has to be opened from that screen first. */
    public record Place(List<String> screen, String path, String button, boolean open) {}

    record Definition(String text, String page, String count, List<String> source) {}

    record PlaceDefinition(String permission, String page, String button, boolean open) {}

    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    record Button(String page, String tab, String label, List<String> needs) {}

    record Entry(String permission, List<Definition> steps) {}

    static final List<Entry> ENTRIES = read("/assistant/prerequisites.json", new TypeReference<List<Entry>>() {});

    static final List<PlaceDefinition> PLACES = read("/assistant/places.json", new TypeReference<List<PlaceDefinition>>() {});

    private static final List<Button> BUTTONS = read("/navigation/settings-index.json", new TypeReference<List<Button>>() {});

    static final int MAX_PLACES = 3;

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

    private static <T> T read(String resource, TypeReference<T> type) {
        try (InputStream file = AssistantPrerequisites.class.getResourceAsStream(resource)) {
            if (file == null) throw new IllegalStateException(resource + " is missing");
            return new ObjectMapper().readValue(file, type);
        } catch (IOException unreadable) {
            throw new UncheckedIOException(unreadable);
        }
    }

    /** The steps for each of the permissions that has an entry, for this person. */
    public Map<String, List<Step>> stepsFor(UserAccount asker, List<String> permissionCodes) {
        Map<String, List<Step>> out = new HashMap<>();
        if (permissionCodes.stream().noneMatch(BY_PERMISSION::containsKey)) return out;
        Map<String, Screen> screens = screens(asker);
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

    /** Where each of the actions is done, for this person. */
    public Map<String, List<Place>> placesFor(UserAccount asker, List<AssistantCatalog.Entry> entries) {
        Map<String, List<Place>> out = new HashMap<>();
        Map<String, Screen> screens = screens(asker);
        for (AssistantCatalog.Entry entry : entries) {
            String code = entry.permissionCode();
            List<Place> places = PLACES.stream().filter(p -> p.permission().equals(code) && screens.containsKey(p.page()))
                    .map(p -> new Place(screens.get(p.page()).trail(), screens.get(p.page()).path(), p.button(), p.open())).toList();
            // a workflow action is named only from places.json: one permission can open buttons that belong to other records
            if (places.isEmpty() && entry.permissionOnly()) {
                places = BUTTONS.stream().filter(b -> b.needs() != null && b.needs().contains(code) && screens.containsKey(b.page())).limit(MAX_PLACES)
                        .map(b -> new Place(screens.get(b.page()).trail(), screens.get(b.page()).path() + (b.tab() == null ? "" : "?tab=" + b.tab()), b.label(), false)).toList();
            }
            if (!places.isEmpty()) out.put(code, places);
        }
        return out;
    }

    /** A screen of the person's menu and the buttons and tabs on it. */
    public record MenuScreen(List<String> screen, List<String> buttons) {}

    /** The screens the person can open. */
    public List<MenuScreen> menuOf(UserAccount asker) {
        return screens(asker).entrySet().stream()
                .map(screen -> new MenuScreen(screen.getValue().trail(), java.util.stream.Stream.concat(
                        PLACES.stream().filter(place -> place.page().equals(screen.getKey())).map(PlaceDefinition::button),
                        BUTTONS.stream().filter(button -> button.page().equals(screen.getKey())).map(Button::label)).distinct().toList()))
                .sorted(java.util.Comparator.comparing((MenuScreen screen) -> String.join(" ", screen.screen())))
                .toList();
    }

    private record Screen(List<String> trail, String path) {}

    /** The screens of the person's menu, by menu id. */
    private Map<String, Screen> screens(UserAccount asker) {
        Map<String, Screen> screens = new HashMap<>();
        collect(navigation.getNavigation(asker, permissions.getPermissionCodes(asker)), List.of(), screens);
        return screens;
    }

    private static void collect(List<NavigationItemResponse> items, List<String> trail, Map<String, Screen> screens) {
        if (items == null) return;
        for (NavigationItemResponse item : items) {
            List<String> here = new ArrayList<>(trail);
            here.add(item.label());
            if (item.path() != null) screens.put(item.id(), new Screen(List.copyOf(here), item.path()));
            collect(item.children(), here, screens);
        }
    }
}
