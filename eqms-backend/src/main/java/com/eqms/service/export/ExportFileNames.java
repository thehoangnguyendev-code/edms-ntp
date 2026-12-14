package com.eqms.service.export;

import com.eqms.service.training.TrainingFileNames;
import com.eqms.util.DateTimeFormatUtils;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * The name (without the extension) of a file the system makes: what it is, whose data it holds and when it was made, for example
 * {@code Training-Gap-List_Quality-Control_07122026_1944}. Each part is free of accents and of characters a file system refuses; the time stamp is that of the table exports.
 */
public final class ExportFileNames {
    private static final int MAX_PART = 80;

    private ExportFileNames() {
    }

    /** The time a file was made, as every downloaded file carries it. */
    public static String stamp(Instant when) {
        return DateTimeFormatter.ofPattern("ddMMyyyy_HHmm").withZone(DateTimeFormatUtils.ZONE).format(when);
    }

    public static String of(String... parts) {
        List<String> name = new ArrayList<>();
        for (String part : parts) {
            String safe = TrainingFileNames.sanitize(part);
            if (safe.length() > MAX_PART) safe = safe.substring(0, MAX_PART).replaceAll("[-_.]+$", "");
            if (!safe.isEmpty()) name.add(safe);
        }
        name.add(stamp(Instant.now()));
        return String.join("_", name);
    }
}
