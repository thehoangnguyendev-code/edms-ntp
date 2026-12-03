package com.eqms.util;

import jakarta.servlet.http.HttpServletRequest;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The device of a sign-in session, as precise as the browser lets it be known, for the list of active sessions and the Logged-in Users screen.
 * <ol>
 *   <li>The description the application itself sends ({@value #HEADER}): in Chromium browsers it is read from navigator.userAgentData, which gives
 *       what the reduced User-Agent hides (Windows 11 vs 10, the macOS and Android versions, the model of a phone): "Microsoft Edge 131 · Windows 11".</li>
 *   <li>The User-Agent Client Hints headers, when the browser sends them.</li>
 *   <li>The User-Agent, with the versions it still carries ("Safari 17.5 · iPhone · iOS 17.5").</li>
 * </ol>
 * The description is only shown to people; it is never used to decide access. What the client sends is cleaned (one line, printable, at most 120 characters).
 */
public final class DeviceDescriptions {

    public static final String HEADER = "X-Client-Device";
    private static final int MAX = 120;
    private static final String SEP = " · ";

    private DeviceDescriptions() {
    }

    /** The description of the device that made this request, or null when nothing is known. */
    public static String fromRequest(HttpServletRequest request) {
        if (request == null) return null;
        String sent = clean(decode(request.getHeader(HEADER)));
        if (sent != null) return sent;
        String hinted = fromClientHints(request);
        if (hinted != null) return hinted;
        return describe(request.getHeader("User-Agent"));
    }

    /** Only what the application itself sent ({@value #HEADER}), cleaned; null when it sent nothing. */
    public static String sentBy(HttpServletRequest request) {
        return request == null ? null : clean(decode(request.getHeader(HEADER)));
    }

    /** The device of a saved session: its saved name, else one read from its User-Agent, else "Unknown Device". */
    public static String forSession(String savedName, String userAgent) {
        if (savedName != null && !savedName.isBlank()) return savedName;
        String described = describe(userAgent);
        return described == null ? "Unknown Device" : described;
    }

    /** A readable device from a User-Agent alone: browser and major version, platform and its version when the User-Agent still carries it. */
    public static String describe(String userAgent) {
        if (userAgent == null || userAgent.isBlank()) return null;
        String lower = userAgent.toLowerCase(Locale.ROOT);
        String browser = browser(userAgent, lower);
        String platform = platform(userAgent, lower);
        if (browser != null) return platform == null ? browser : browser + SEP + platform;
        if (lower.startsWith("python-") || lower.startsWith("python/")) return "Python script";
        if (lower.startsWith("curl/")) return "curl";
        if (lower.startsWith("postman")) return "Postman";
        return platform;
    }

    private static String fromClientHints(HttpServletRequest request) {
        String platform = unquote(request.getHeader("Sec-CH-UA-Platform"));
        if (platform == null) return null;
        String version = unquote(request.getHeader("Sec-CH-UA-Platform-Version"));
        String model = unquote(request.getHeader("Sec-CH-UA-Model"));
        String browser = brand(request.getHeader("Sec-CH-UA-Full-Version-List"));
        if (browser == null) browser = brand(request.getHeader("Sec-CH-UA"));
        StringBuilder out = new StringBuilder();
        if (browser != null) out.append(browser).append(SEP);
        out.append(platformName(platform, version));
        if (model != null) out.append(SEP).append(model);
        return clean(out.toString());
    }

    /** Windows 11 reports a platform version of 13 or more; macOS and the others report their own version. */
    static String platformName(String platform, String version) {
        if (version == null || version.isBlank()) return platform;
        String[] parts = version.split("\\.");
        int major = parts[0].chars().allMatch(Character::isDigit) && !parts[0].isEmpty() ? Integer.parseInt(parts[0]) : -1;
        if ("Windows".equalsIgnoreCase(platform)) return major >= 13 ? "Windows 11" : major >= 1 ? "Windows 10" : "Windows";
        if ("macOS".equalsIgnoreCase(platform)) return "macOS " + (parts.length > 1 && !"0".equals(parts[1]) ? parts[0] + "." + parts[1] : parts[0]);
        if ("Android".equalsIgnoreCase(platform) || "Chrome OS".equalsIgnoreCase(platform) || "iOS".equalsIgnoreCase(platform)) return platform + " " + parts[0];
        return platform;
    }

    private static String brand(String brands) {
        if (brands == null) return null;
        Matcher m = Pattern.compile("\"([^\"]+)\";v=\"([^\"]+)\"").matcher(brands);
        String fallback = null;
        while (m.find()) {
            String name = m.group(1);
            String major = m.group(2).split("\\.")[0];
            if (name.toLowerCase(Locale.ROOT).contains("not") && name.toLowerCase(Locale.ROOT).contains("brand")) continue;
            if ("Chromium".equals(name)) { fallback = "Chromium " + major; continue; }
            return name + " " + major;
        }
        return fallback;
    }

    private static String browser(String ua, String lower) {
        String[][] known = {
                {"edg/", "Edg/", "Microsoft Edge"}, {"edga/", "EdgA/", "Microsoft Edge"}, {"edgios/", "EdgiOS/", "Microsoft Edge"},
                {"opr/", "OPR/", "Opera"}, {"crios/", "CriOS/", "Google Chrome"}, {"fxios/", "FxiOS/", "Mozilla Firefox"},
                {"firefox/", "Firefox/", "Mozilla Firefox"}, {"chrome/", "Chrome/", "Google Chrome"},
        };
        for (String[] k : known) {
            if (lower.contains(k[0])) return k[2] + version(ua, k[1]);
        }
        if (lower.contains("safari/") && lower.contains("version/")) return "Safari" + version(ua, "Version/");
        return null;
    }

    private static String platform(String ua, String lower) {
        Matcher ios = Pattern.compile("(?:iPhone OS|CPU OS) (\\d+)[_.](\\d+)").matcher(ua);
        if (lower.contains("iphone")) return "iPhone" + (ios.find() ? SEP + "iOS " + ios.group(1) + "." + ios.group(2) : "");
        if (lower.contains("ipad")) return "iPad" + (ios.find() ? SEP + "iPadOS " + ios.group(1) + "." + ios.group(2) : "");
        Matcher android = Pattern.compile("Android (\\d+)(?:; ([^;)]+))?").matcher(ua);
        if (android.find()) {
            String model = android.group(2) == null ? null : android.group(2).trim();
            boolean reduced = model == null || "K".equals(model) || model.isBlank();
            return "Android " + android.group(1) + (reduced ? "" : SEP + model);
        }
        if (lower.contains("windows")) return "Windows";
        if (lower.contains("mac os x") || lower.contains("macintosh")) return "macOS";
        if (lower.contains("cros")) return "Chrome OS";
        if (lower.contains("linux")) return "Linux";
        return null;
    }

    private static String version(String ua, String token) {
        int at = ua.indexOf(token);
        if (at < 0) return "";
        Matcher m = Pattern.compile("(\\d+)").matcher(ua.substring(at + token.length()));
        return m.lookingAt() ? " " + m.group(1) : "";
    }

    private static String decode(String value) {
        if (value == null) return null;
        try {
            return URLDecoder.decode(value, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ex) {
            return value;
        }
    }

    private static String unquote(String value) {
        if (value == null) return null;
        String v = value.trim();
        if (v.length() >= 2 && v.startsWith("\"") && v.endsWith("\"")) v = v.substring(1, v.length() - 1);
        return v.isBlank() ? null : v;
    }

    /** One printable line of at most 120 characters, or null. */
    static String clean(String value) {
        if (value == null) return null;
        String one = value.replaceAll("[\\p{Cntrl}\\p{Cf}]+", " ").replaceAll("\\s+", " ").trim();
        if (one.isEmpty()) return null;
        return one.length() > MAX ? one.substring(0, MAX).trim() : one;
    }
}
