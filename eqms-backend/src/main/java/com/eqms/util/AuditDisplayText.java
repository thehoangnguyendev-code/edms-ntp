package com.eqms.util;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Display-time cleanup for Audit Trail text. Identifiers (UUIDs) are for the server and the database only and must never reach a
 * user. Stored audit rows are immutable and are never rewritten; older rows that carry a raw id inside their text are cleaned here
 * when they are returned.
 *
 * "Name (uuid)" becomes "Name"; "Label uuid" becomes "Label"; a value that is only an id (or follows "Label: ") becomes a dash.
 *
 * A picture stored as text (rows written before 2026-11-17 hold whole logos) is named by its size and fingerprint, as such a change is written today.
 */
public final class AuditDisplayText {

    private static final String UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    private static final Pattern BRACKETED = Pattern.compile("\\s*[(\\[]\\s*" + UUID + "\\s*[)\\]]");
    private static final Pattern BARE = Pattern.compile(UUID);

    private static final Pattern PICTURE = Pattern.compile("data:([\\w.+-]+/[\\w.+-]+);base64,[A-Za-z0-9+/=]{200,}");

    private AuditDisplayText() {
    }

    public static String hideIds(String text) {
        if (text == null || text.length() < 36) {
            return text;
        }
        String result = BRACKETED.matcher(namePictures(text)).replaceAll("");
        Matcher m = BARE.matcher(result);
        StringBuilder out = new StringBuilder();
        int last = 0;
        while (m.find()) {
            String before = result.substring(last, m.start());
            String trimmed = before.stripTrailing();
            boolean standsAlone = trimmed.isEmpty() || trimmed.endsWith(":") || trimmed.endsWith("=") || trimmed.endsWith("->")
                    || trimmed.endsWith("→") || trimmed.endsWith(",") || trimmed.endsWith("|");
            if (standsAlone) {
                out.append(before).append("—");
            } else {
                out.append(trimmed);
            }
            last = m.end();
        }
        out.append(result.substring(last));
        return out.toString();
    }

    private static String namePictures(String text) {
        if (!text.contains(";base64,")) {
            return text;
        }
        return PICTURE.matcher(text).replaceAll(found -> Matcher.quoteReplacement(
                "[" + found.group(1) + ", " + found.group().length() + " characters, sha256:" + fingerprint(found.group()) + "]"));
    }

    private static String fingerprint(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 16);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
