package com.eqms.service.assistant;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/** The one thing the server reads from a question itself: whether it asks what a named profile or person may do. */
final class AssistantQuestion {

    private static final List<String> ALLOWED_PHRASES = List.of("lam duoc gi", "duoc lam gi", "co quyen gi", "quyen gi", "cho phep gi", "what can", "what does", "gives", "allows");

    static boolean asksWhatIsAllowed(String folded) {
        return ALLOWED_PHRASES.stream().anyMatch(folded::contains);
    }

    /** Lower case, no accents, no punctuation. */
    static String fold(String text) {
        String normalised = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").replace('đ', 'd').replace('Đ', 'D');
        return normalised.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ").replaceAll("\\s+", " ").trim();
    }

    private AssistantQuestion() {
    }
}
