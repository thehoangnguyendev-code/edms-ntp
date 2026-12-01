package com.eqms.service;

import com.eqms.entity.UserAccount;

import java.time.LocalDate;
import java.util.UUID;

/**
 * The narrow door from Training Management to Document Control for SOP.0001 5.3.3: when Document Control confirms the completion of a training (one signature), every revision of that training that
 * waits in Pending Training gets its actual completion date and moves to Ready for Publishing, without a second step. Implemented by the revision service; Training Management only knows this.
 */
public interface DocumentTrainingCompletion {
    /** Returns how many revisions were completed. {@code signatureNote} names the signature of the training confirmation that the revision signature rests on. */
    int completeRevisionsOfTraining(UUID activityId, UserAccount actor, LocalDate completedOn, String signatureNote);
}
