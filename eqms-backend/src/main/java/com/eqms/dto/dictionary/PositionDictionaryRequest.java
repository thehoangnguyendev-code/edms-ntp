package com.eqms.dto.dictionary;

import jakarta.validation.constraints.NotBlank;

public record PositionDictionaryRequest(
        @NotBlank String name,
        @NotBlank String businessUnit,
        /** Required, except for a senior management position (a director belongs to no department). */
        String department,
        String description,
        Boolean isActive,
        Boolean seniorManagement
) {
}
