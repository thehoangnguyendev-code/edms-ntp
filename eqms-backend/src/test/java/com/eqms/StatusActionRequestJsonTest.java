package com.eqms;

import com.eqms.dto.user.StatusActionRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** The names the user screens send for the date of a termination and of a suspension. */
class StatusActionRequestJsonTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void terminationDateFromTheScreenIsTheDate() throws Exception {
        StatusActionRequest request = mapper.readValue("{\"reason\":\"Other\",\"terminationDate\":\"2026-12-12\",\"signatureToken\":\"t\"}", StatusActionRequest.class);
        assertThat(request.date()).isEqualTo("2026-12-12");
    }

    @Test
    void suspendedUntilFromTheScreenIsTheDate() throws Exception {
        StatusActionRequest request = mapper.readValue("{\"reason\":\"Leave\",\"suspendedUntil\":\"2027-01-05\",\"signatureToken\":\"t\"}", StatusActionRequest.class);
        assertThat(request.date()).isEqualTo("2027-01-05");
    }

    @Test
    void theShortNameStillWorks() throws Exception {
        assertThat(mapper.readValue("{\"reason\":\"x\",\"date\":\"2026-01-01\",\"signatureToken\":\"t\"}", StatusActionRequest.class).date()).isEqualTo("2026-01-01");
    }
}
