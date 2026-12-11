package com.eqms.service.ai;

/** A call to an AI service that did not work. The message is safe to show: it never holds the API key. */
public class AiCallException extends Exception {
    private final int status;

    public AiCallException(String message) {
        this(message, 0);
    }

    public AiCallException(String message, int status) {
        super(message);
        this.status = status;
    }

    /** The HTTP status the service answered with, 0 when there was no answer. */
    public int status() {
        return status;
    }
}
