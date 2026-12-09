package com.eqms.service;

import com.eqms.dto.navigation.NavigationItemResponse;
import com.eqms.util.SearchText;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Finds a setting, an action or a tab inside the pages, in English or Vietnamese, with or without marks. Only pages of the menu given by the
 * caller are offered, and an action only with one of its permissions, so a person never learns of a setting of a page they cannot open nor is
 * sent to a button they do not have. The list, navigation/settings-index.json, is built from the screens by a test of the frontend.
 */
final class SettingsSearch {
    record Found(String id, String title, String subtitle, String path) {
    }

    private record Entry(String page, String tab, String tabLabel, String label, String vi, String words, List<String> needs) {
    }

    private record Page(String path, String trail, String names) {
    }

    private record Match(int score, int length, Found found) {
    }

    private static final List<Entry> ENTRIES = read("/navigation/settings-index.json", new TypeReference<List<Entry>>() {
    });
    private static final Map<String, List<String>> MENU_NAMES = read("/navigation/menu-names.json", new TypeReference<Map<String, List<String>>>() {
    });

    private SettingsSearch() {
    }

    private static <T> T read(String resource, TypeReference<T> type) {
        try (InputStream file = SettingsSearch.class.getResourceAsStream(resource)) {
            if (file == null) throw new IllegalStateException(resource + " is missing");
            return new ObjectMapper().readValue(file, type);
        } catch (IOException unreadable) {
            throw new UncheckedIOException(unreadable);
        }
    }

    static List<Found> search(List<NavigationItemResponse> menu, Set<String> permissions, String query) {
        List<String> words = Arrays.stream(SearchText.fold(query).trim().split("\\s+")).filter(w -> !w.isEmpty()).toList();
        if (words.isEmpty()) return List.of();
        Map<String, Page> pages = new HashMap<>();
        collect(menu, "", "", pages);
        String asTyped = exact(query);
        Set<String> held = permissions.stream().map(code -> code.toLowerCase(Locale.ROOT)).collect(Collectors.toSet());
        List<Match> matches = new ArrayList<>();
        for (Entry entry : ENTRIES) {
            Page page = pages.get(entry.page());
            if (page == null) continue;
            if (entry.needs() != null && !held.contains("*") && entry.needs().stream().noneMatch(held::contains)) continue;
            String name = SearchText.fold(entry.label() + " " + entry.vi());
            String own = name + " " + SearchText.fold(entry.words());
            String around = own + " " + SearchText.fold(entry.tabLabel()) + " " + page.names();
            // at least one word must be about the setting itself, or the name of a page would list everything in it
            if (words.stream().noneMatch(own::contains) || !words.stream().allMatch(around::contains)) continue;
            int score = exact(entry.label()).contains(asTyped) || exact(entry.vi()).contains(asTyped) ? 0
                    : words.stream().allMatch(name::contains) ? 1
                    : words.stream().allMatch(own::contains) ? 2 : 3;
            String trail = entry.tabLabel() == null || entry.tabLabel().equals(entry.label()) ? page.trail() : page.trail() + " > " + entry.tabLabel();
            String path = page.path() + "?" + (entry.tab() == null ? "" : "tab=" + entry.tab() + "&")
                    + "find=" + URLEncoder.encode(entry.label(), StandardCharsets.UTF_8);
            matches.add(new Match(score, entry.label().length(), new Found(entry.page() + "|" + entry.label(), entry.label(), trail, path)));
        }
        return matches.stream().sorted(Comparator.comparingInt(Match::score).thenComparingInt(Match::length)).map(Match::found).toList();
    }

    private static void collect(List<NavigationItemResponse> items, String trail, String names, Map<String, Page> pages) {
        if (items == null) return;
        for (NavigationItemResponse item : items) {
            String here = trail.isEmpty() ? item.label() : trail + " > " + item.label();
            String allNames = names + " " + SearchText.fold(item.label() + " " + String.join(" ", MENU_NAMES.getOrDefault(item.id(), List.of())));
            if (item.path() != null) pages.put(item.id(), new Page(item.path(), here, allNames));
            collect(item.children(), here, allNames, pages);
        }
    }

    /** As typed, marks kept: only the case and the form of the characters are ignored. */
    private static String exact(String value) {
        return Normalizer.normalize(value.trim(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
    }
}
