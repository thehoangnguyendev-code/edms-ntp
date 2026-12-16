package com.eqms.exception;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** An unexpected error always answers JSON, even where an export or event stream chose another content type. */
class GlobalExceptionHandlerErrorBodyTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void unexpectedErrorIsExplicitlyJson() {
        ResponseEntity<ApiErrorResponse> response = handler.handleUnexpected(new IllegalStateException("boom"));

        assertEquals(500, response.getStatusCode().value());
        assertEquals(MediaType.APPLICATION_JSON, response.getHeaders().getContentType());
        assertEquals("INTERNAL_ERROR", response.getBody().error().code());
    }

    @Test
    void aTextLongerThanItsColumnIsRefusedWithTheLimit() {
        var tooLong = new org.springframework.dao.DataIntegrityViolationException("could not execute",
                new java.sql.SQLException("ERROR: value too long for type character varying(500)", "22001"));
        ResponseEntity<ApiErrorResponse> response = handler.handleDataIntegrity(tooLong);

        assertEquals(400, response.getStatusCode().value());
        assertEquals("BAD_REQUEST", response.getBody().error().code());
        assertEquals("TEXT_TOO_LONG: A text is longer than allowed (at most 500 characters). Shorten it and try again.", response.getBody().error().message());
    }

    @Test
    void anotherConstraintKeepsItsAnswer() {
        var duplicate = new org.springframework.dao.DataIntegrityViolationException("could not execute",
                new java.sql.SQLException("ERROR: duplicate key value violates unique constraint", "23505"));
        ResponseEntity<ApiErrorResponse> response = handler.handleDataIntegrity(duplicate);

        assertEquals(409, response.getStatusCode().value());
        assertEquals("DATA_INTEGRITY_ERROR", response.getBody().error().code());
    }

    @Test
    void aClosedConnectionIsQuietlyIgnored() {
        assertDoesNotThrow(() -> handler.handleClientGone(new AsyncRequestNotUsableException("Response not usable after response errors")));
    }

    @Test
    void anAsyncTimeoutIsQuietlyIgnored() {
        assertDoesNotThrow(() -> handler.handleAsyncTimeout(new AsyncRequestTimeoutException()));
    }

    @Test
    void aResponseStatusErrorCarriesACodeThatMatchesItsHttpStatus() {
        assertCode(404, "RESOURCE_NOT_FOUND");
        assertCode(403, "FORBIDDEN");
        assertCode(409, "INVALID_STATE");
        assertCode(400, "BAD_REQUEST");
        assertCode(401, "UNAUTHORIZED");
        assertCode(422, "BAD_REQUEST");
    }

    @Test
    void aResponseStatusErrorKeepsItsHttpStatusAndMessage() {
        org.springframework.web.server.ResponseStatusException refusal =
                new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "TRAINING_ALREADY_CLOSED");
        ResponseEntity<ApiErrorResponse> response = handler.handleNotFound(refusal);

        assertEquals(409, response.getStatusCode().value());
        assertEquals(refusal.getMessage(), response.getBody().error().message());
    }

    private void assertCode(int status, String code) {
        ResponseEntity<ApiErrorResponse> response = handler.handleNotFound(
                new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.valueOf(status), "x"));
        assertEquals(status, response.getStatusCode().value());
        assertEquals(code, response.getBody().error().code());
    }
}
