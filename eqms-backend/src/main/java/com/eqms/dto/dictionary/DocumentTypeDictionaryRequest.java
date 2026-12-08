package com.eqms.dto.dictionary;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record DocumentTypeDictionaryRequest(
        @NotBlank String name,
        @NotBlank String shortCode,
        @NotNull @Min(0) Integer currentSequence,
        String description,
        Boolean isActive,
        /**
         * The Document Name Format to use for this type's document numbers (Phase 2 of the
         * Document Name Formats feature). Null keeps whatever the type already has (or the seeded
         * "Standard" default for a new type) -- see DocumentComponentResolver#isEligibleAsDocumentNumberFormat
         * for why only a narrow set of Formats are actually accepted here.
         */
        UUID nameFormatId,
        /** The text on the band of the Knowledge Base icon (up to 6 characters); empty means the Short Code. */
        String iconLabel,
        /** The colour of the Knowledge Base icon as #rrggbb; empty means a colour chosen from the palette. */
        String iconColor,
        /** Months between two periodic reviews of a document of this type; empty means the type has no fixed cycle. */
        @Min(1) @jakarta.validation.constraints.Max(600) Integer periodicReviewCycleMonths,
        /** A ticked box skips the stage for the documents of this type (null leaves it as it is; a new type skips nothing). */
        Boolean skipReview,
        Boolean skipApproval,
        Boolean skipTraining,
        /** A ticked box lets the documents of this type be used to make online records (null leaves it as it is). */
        Boolean allowsOnlineRecords
) {
    /** Compatibility constructor for callers compiled before the stages could be skipped. */
    public DocumentTypeDictionaryRequest(String name, String shortCode, Integer currentSequence, String description, Boolean isActive, UUID nameFormatId, String iconLabel, String iconColor, Integer periodicReviewCycleMonths) {
        this(name, shortCode, currentSequence, description, isActive, nameFormatId, iconLabel, iconColor, periodicReviewCycleMonths, null, null, null, null);
    }

    /** Compatibility constructor for callers compiled before the icon existed. */
    public DocumentTypeDictionaryRequest(String name, String shortCode, Integer currentSequence, String description, Boolean isActive, UUID nameFormatId) {
        this(name, shortCode, currentSequence, description, isActive, nameFormatId, null, null, null, null, null, null, null);
    }

    /** Compatibility constructor for callers compiled before the review cycle existed. */
    public DocumentTypeDictionaryRequest(String name, String shortCode, Integer currentSequence, String description, Boolean isActive, UUID nameFormatId, String iconLabel, String iconColor) {
        this(name, shortCode, currentSequence, description, isActive, nameFormatId, iconLabel, iconColor, null, null, null, null, null);
    }
}
