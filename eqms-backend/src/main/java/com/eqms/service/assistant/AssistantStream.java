package com.eqms.service.assistant;

import com.eqms.service.ai.AiProviderClient;

import java.util.function.Consumer;

/**
 * Passes on what the AI service writes while it is writing, without the parts that are not for the person: the first line naming the actions, the
 * mark for a question outside the system, and a request to read data. What the service thinks is passed on as it is.
 */
final class AssistantStream implements AiProviderClient.Listener {
    private final Consumer<String> out;
    private final StringBuilder head = new StringBuilder();
    private boolean open;
    private boolean shut;
    /** The end of what has arrived that may be the start of the mark of the next questions. */
    private String held = "";
    private static final String NEXT = "FOLLOW_UP";

    AssistantStream(Consumer<String> out) {
        this.out = out;
    }

    @Override
    public void accept(String part) {
        if (shut) return;
        if (open) {
            pass(part);
            return;
        }
        head.append(part);
        String start = head.toString().stripLeading();
        if (start.startsWith("OUT_OF_SCOPE") || start.startsWith("LOOKUP")) {
            shut = true;
        } else if (start.startsWith("ACTIONS")) {
            int end = start.indexOf('\n');
            if (end >= 0) release(start.substring(end + 1).stripLeading());
        } else if (!"OUT_OF_SCOPE".startsWith(start) && !"ACTIONS".startsWith(start) && !"LOOKUP".startsWith(start)) {
            release(start);
        }
    }

    @Override
    public void thought(String part) {
        if (out instanceof AiProviderClient.Listener listener) listener.thought(part);
    }

    private void release(String text) {
        open = true;
        if (!text.isEmpty()) pass(text);
    }

    /** The next questions are not part of the words being written: nothing from their mark on is passed. */
    private void pass(String part) {
        String text = held + part;
        int mark = text.indexOf(NEXT);
        int end = mark >= 0 ? mark : text.length();
        if (mark < 0) {
            for (int length = Math.min(NEXT.length() - 1, text.length()); length > 0; length--) {
                if (NEXT.startsWith(text.substring(text.length() - length))) {
                    end = text.length() - length;
                    break;
                }
            }
        }
        if (end > 0) out.accept(text.substring(0, end));
        shut = mark >= 0;
        held = shut ? "" : text.substring(end);
    }
}
