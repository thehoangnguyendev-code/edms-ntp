package com.eqms.util;

import java.util.function.Supplier;

/**
 * How wide a list searches. A list screen searches everything it knows about a record (description, author, department, note...). The search box of the top
 * bar draws only the code, the name and one line under them, so it asks the same list services to compare the words with those columns only: otherwise the
 * few records it takes could all match something that is not drawn, and the record whose name matches would be left out.
 *
 * <p>This narrows the comparison of the words and nothing else: permissions, visibility and every other filter are those of the list.
 */
public final class SearchBreadth {
    private static final ThreadLocal<Boolean> SHOWN_ONLY = new ThreadLocal<>();

    private SearchBreadth() {
    }

    /** True while the current thread answers the search box of the top bar. */
    public static boolean shownOnly() {
        return Boolean.TRUE.equals(SHOWN_ONLY.get());
    }

    /** Runs {@code work} comparing the words with the shown columns only; the thread is left as it was. */
    public static <T> T onShownColumns(Supplier<T> work) {
        Boolean before = SHOWN_ONLY.get();
        SHOWN_ONLY.set(Boolean.TRUE);
        try {
            return work.get();
        } finally {
            if (before == null) SHOWN_ONLY.remove();
            else SHOWN_ONLY.set(before);
        }
    }
}
