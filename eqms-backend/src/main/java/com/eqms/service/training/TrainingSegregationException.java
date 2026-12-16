package com.eqms.service.training;

import com.eqms.entity.UserAccount;

import java.util.UUID;

/**
 * An action refused because the person must be kept apart from the record (their own attendance or assessment, a scan or a transcription they made, a step they may not sign). It is an
 * IllegalArgumentException with the same code, and it names the record, so that the refusal is written in the Audit Trail after the refused transaction is rolled back (owner 2026-12-16).
 */
public class TrainingSegregationException extends IllegalArgumentException {
    private final transient UserAccount actor;
    private final String objectType;
    private final String objectNumber;
    private final UUID objectId;
    private final String what;

    public TrainingSegregationException(String code, UserAccount actor, String objectType, Object objectNumber, UUID objectId, String what) {
        super(code);
        this.actor = actor;
        this.objectType = objectType;
        this.objectNumber = objectNumber == null ? null : String.valueOf(objectNumber);
        this.objectId = objectId;
        this.what = what;
    }

    public UserAccount actor() { return actor; }
    public String objectType() { return objectType; }
    public String objectNumber() { return objectNumber; }
    public UUID objectId() { return objectId; }
    public String what() { return what; }
}
