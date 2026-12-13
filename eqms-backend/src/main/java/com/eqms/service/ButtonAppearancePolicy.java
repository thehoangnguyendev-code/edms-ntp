package com.eqms.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Set;

/** Allowlisted presentation only; no executable CSS, action keys or permissions. */
final class ButtonAppearancePolicy {
    private static final Set<String> RADII = Set.of("square", "small", "standard", "large", "pill");
    private static final Set<String> VARIANTS = Set.of("default", "outline", "outline-emerald", "ghost", "destructive", "secondary", "link");
    private static final Set<String> STYLES = Set.of("filled", "outline", "soft", "ghost", "link");
    private static final Set<String> SIZES = Set.of("xs", "sm", "default", "lg", "xl", "icon-sm", "icon", "icon-lg");
    private ButtonAppearancePolicy() { }

    static void validate(JsonNode general) {
        JsonNode value = general == null ? null : general.path("appearance").get("buttonAppearance");
        if (value == null || value.isNull()) return;
        if (!value.isObject()) throw invalid();
        var fields = value.fields();
        while (fields.hasNext()) {
            var field = fields.next();
            if (field.getKey().equals("radius")) {
                if (!field.getValue().isTextual() || !RADII.contains(field.getValue().asText())) throw invalid();
            } else if (field.getKey().equals("variants") || field.getKey().equals("sizes")) {
                if (!field.getValue().isObject()) throw invalid();
                var entries = field.getValue().fields();
                while (entries.hasNext()) {
                    var entry = entries.next();
                    if (!validEntry(field.getKey(), entry.getKey(), entry.getValue())) throw invalid();
                }
            } else throw invalid();
        }
    }

    /** Legacy malformed fields never become public styles; only known values leave the server. */
    static JsonNode publicValue(JsonNode appearance) {
        JsonNode value = appearance == null ? null : appearance.get("buttonAppearance");
        if (value == null || !value.isObject()) return null;
        ObjectNode result = JsonNodeFactory.instance.objectNode();
        if (value.path("radius").isTextual() && RADII.contains(value.path("radius").asText())) result.put("radius", value.path("radius").asText());
        for (String field : new String[] {"variants", "sizes"}) {
            if (!value.path(field).isObject()) continue;
            ObjectNode map = JsonNodeFactory.instance.objectNode();
            value.path(field).fields().forEachRemaining(entry -> {
                if (validEntry(field, entry.getKey(), entry.getValue())) map.put(entry.getKey(), entry.getValue().asText());
            });
            if (!map.isEmpty()) result.set(field, map);
        }
        return result;
    }

    private static boolean validEntry(String field, String key, JsonNode value) {
        if (!value.isTextual()) return false;
        String target = value.asText();
        if (field.equals("variants")) return VARIANTS.contains(key) && STYLES.contains(target) && !(key.equals("destructive") && target.equals("link"));
        return SIZES.contains(key) && SIZES.contains(target) && key.startsWith("icon") == target.startsWith("icon");
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("buttonAppearance must contain supported radius, variants and compatible sizes");
    }
}
