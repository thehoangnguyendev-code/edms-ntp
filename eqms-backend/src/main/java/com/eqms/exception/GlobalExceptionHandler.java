package com.eqms.exception;

import com.eqms.auth.UnauthorizedException;
import com.eqms.exception.RevisionWorkspaceBatchValidationException;
import com.eqms.exception.RevisionWorkspaceValidationIssue;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.List;
import java.util.UUID;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(MethodArgumentNotValidException exception) {
        List<ApiErrorResponse.ErrorDetail> details = exception.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(this::toDetail)
                .toList();

        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "VALIDATION_ERROR",
                                "Invalid request data",
                                details
                        )
                ));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleUnreadableMessage(HttpMessageNotReadableException exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                "Request body is not valid JSON or does not match the API contract",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ApiErrorResponse> handleUnauthorized(UnauthorizedException exception) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                exception.getCode() == null ? "UNAUTHORIZED" : exception.getCode(),
                                exception.getMessage() == null ? "Authentication required" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler({EntityNotFoundException.class, ResponseStatusException.class})
    public ResponseEntity<ApiErrorResponse> handleNotFound(RuntimeException exception) {
        HttpStatus status = exception instanceof ResponseStatusException responseStatusException
                ? HttpStatus.valueOf(responseStatusException.getStatusCode().value())
                : HttpStatus.NOT_FOUND;

        return ResponseEntity.status(status)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                codeFor(status),
                                exception.getMessage() == null ? "Resource not found" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    /** The machine code of a ResponseStatusException follows its HTTP status; only a missing record is RESOURCE_NOT_FOUND. */
    private static String codeFor(HttpStatus status) {
        return switch (status) {
            case UNAUTHORIZED -> "UNAUTHORIZED";
            case FORBIDDEN -> "FORBIDDEN";
            case CONFLICT -> "INVALID_STATE";
            case NOT_FOUND -> "RESOURCE_NOT_FOUND";
            default -> status.is4xxClientError() ? "BAD_REQUEST" : "INTERNAL_ERROR";
        };
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.WorkflowDeniedAuditService deniedAudit;

    /** A refusal by separation of duties in Training Management: written in the Audit Trail (the refused transaction is already rolled back), answered like any refused request. */
    @ExceptionHandler(com.eqms.service.training.TrainingSegregationException.class)
    public ResponseEntity<ApiErrorResponse> handleSegregation(com.eqms.service.training.TrainingSegregationException refusal) {
        try {
            if (deniedAudit != null) deniedAudit.recordDenied(refusal.actor(), refusal.objectType(), refusal.objectNumber(), refusal.objectId(), "WORKFLOW_ACCESS_DENIED", null,
                    "Refused by separation of duties: " + refusal.what() + ".");
        } catch (RuntimeException failure) {
            log.error("The refusal {} could not be written in the Audit Trail", refusal.getMessage(), failure);
        }
        return handleBadRequest(refusal);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiErrorResponse> handleBadRequest(IllegalArgumentException exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(RevisionUploadValidationException.class)
    public ResponseEntity<ApiErrorResponse> handleRevisionUploadValidation(RevisionUploadValidationException exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                exception.getCode(),
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ApiErrorResponse> handleIllegalState(IllegalStateException exception) {
        // Services throw IllegalStateException for "the record is not in a state that allows this"
        // (a business conflict), which is a client-visible 409 -- not a server fault.
        log.warn("Business state conflict while processing request: {}", exception.getMessage());
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "INVALID_STATE",
                                exception.getMessage() == null ? "Unexpected server error" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(ExternalIntegrationException.class)
    public ResponseEntity<ApiErrorResponse> handleExternalIntegration(ExternalIntegrationException exception) {
        // #16: the raw upstream detail (e.g. a Microsoft Graph response body) is logged here,
        // server-side only, and never returned to the client -- see ExternalIntegrationException's
        // javadoc for why this handler exists separately from the generic IllegalStateException one.
        log.error("External integration failure: {}", exception.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "EXTERNAL_INTEGRATION_ERROR",
                                exception.getSafeMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(com.eqms.service.ClamAvScanService.VirusScanUnavailableException.class)
    public ResponseEntity<ApiErrorResponse> handleVirusScanUnavailable(com.eqms.service.ClamAvScanService.VirusScanUnavailableException exception) {
        log.warn("Virus scan service unavailable", exception);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "VIRUS_SCAN_UNAVAILABLE",
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(RevisionWorkspaceBatchValidationException.class)
    public ResponseEntity<ApiErrorResponse> handleRevisionWorkspaceBatchValidation(RevisionWorkspaceBatchValidationException exception) {
        List<ApiErrorResponse.ErrorDetail> details = exception.getIssues().stream()
                .map(this::toDetail)
                .toList();

        return ResponseEntity.unprocessableEntity()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "WORKSPACE_BATCH_VALIDATION_ERROR",
                                "Revision workspace batch validation failed",
                                details
                        )
                ));
    }

    // Document Cancel/Obsolete precondition failures (TBR-DOC-008/010): expected, recoverable
    // business-state conflicts -- 409 with a stable machine-readable code, never a generic 500.
    @ExceptionHandler(DocumentLifecycleConflictException.class)
    public ResponseEntity<ApiErrorResponse> handleDocumentLifecycleConflict(DocumentLifecycleConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                exception.getCode(),
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    // Revision-lifecycle precondition failures (wrong workflow state, participant action already
    // completed, Cancel attempted outside Draft): expected, recoverable business-state conflicts --
    // 409 with a stable machine-readable code, never a generic 500.
    @ExceptionHandler(RevisionLifecycleConflictException.class)
    public ResponseEntity<ApiErrorResponse> handleRevisionLifecycleConflict(RevisionLifecycleConflictException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                exception.getCode(),
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(RelatedDocumentsNotEffectiveException.class)
    public ResponseEntity<ApiErrorResponse> handleRelatedDocumentsNotEffective(RelatedDocumentsNotEffectiveException exception) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "RELATED_DOCUMENTS_NOT_READY",
                                exception.getMessage(),
                                exception.getDetails()
                        )
                ));
    }

    // Thrown by Hibernate/Spring Data when a save's @Version check fails -- another request
    // modified this same Document/Revision/ControlledCopy between this request's read and write.
    // 409 (not 500) because this is an expected, recoverable concurrency conflict: the client
    // should reload the current state and retry, not treat it as a server fault.
    // 410, per this exception's own class Javadoc: thrown when a Controlled Copy token/grant is
    // otherwise valid but the copy itself is no longer available (Obsoleted/Recalled/Cancelled),
    // including mid-preview-session. Was previously unhandled (fell through to a generic 500).
    @ExceptionHandler(ControlledCopyNotAvailableException.class)
    public ResponseEntity<ApiErrorResponse> handleControlledCopyNotAvailable(ControlledCopyNotAvailableException exception) {
        return ResponseEntity.status(HttpStatus.GONE)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "CONTROLLED_COPY_NOT_AVAILABLE",
                                exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<ApiErrorResponse> handleOptimisticLock(ObjectOptimisticLockingFailureException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "CONCURRENT_MODIFICATION",
                                "This record was changed by another user in the meantime. Reload and try again.",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleDataIntegrity(DataIntegrityViolationException exception) {
        String tooLong = tooLongMessage(exception);
        if (tooLong != null) {
            return ResponseEntity.badRequest()
                    .body(new ApiErrorResponse(new ApiErrorResponse.ErrorBody("BAD_REQUEST", tooLong, List.of())));
        }
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "DATA_INTEGRITY_ERROR",
                                resolveDataIntegrityMessage(exception),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler({MissingServletRequestPartException.class, MultipartException.class})
    public ResponseEntity<ApiErrorResponse> handleMultipart(Exception exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                exception.getMessage() == null || exception.getMessage().isBlank()
                                        ? "File is required"
                                        : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiErrorResponse> handleMaxUpload(MaxUploadSizeExceededException exception) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "PAYLOAD_TOO_LARGE",
                                "Uploaded file is too large",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConstraintViolation(ConstraintViolationException exception) {
        List<ApiErrorResponse.ErrorDetail> details = exception.getConstraintViolations().stream()
                .map(this::toDetail)
                .toList();

        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "VALIDATION_ERROR",
                                "Invalid request data",
                                details
                        )
                ));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException exception) {
        String paramName = exception.getName();
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                "Invalid value supplied for parameter '" + paramName + "'",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(org.springframework.web.bind.MissingRequestHeaderException.class)
    public ResponseEntity<ApiErrorResponse> handleMissingHeader(org.springframework.web.bind.MissingRequestHeaderException exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                "Missing required header '" + exception.getHeaderName() + "'",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiErrorResponse> handleMissingParameter(MissingServletRequestParameterException exception) {
        return ResponseEntity.badRequest()
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "BAD_REQUEST",
                                "Missing required parameter '" + exception.getParameterName() + "'",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException exception) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "METHOD_NOT_ALLOWED",
                                "HTTP method not supported for this endpoint",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException exception) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "UNSUPPORTED_MEDIA_TYPE",
                                "Unsupported content type",
                                List.of()
                        )
                ));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiErrorResponse> handleAccessDenied(AccessDeniedException exception) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "FORBIDDEN",
                                exception.getMessage() == null ? "Access denied" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    // TC-DOC-068/069 (Document Lifecycle Batch D) found this had no dedicated handler: it fell
    // through to the generic Exception handler below, returning 500 for what is actually an
    // authorization denial (documentMasterWorkflowAuthorizationService.require, used by Document
    // Cancel/Obsolete, throws this type -- distinct from Spring Security's AccessDeniedException
    // thrown elsewhere in DocumentAuthorizationService). Mapped identically to AccessDeniedException.
    @ExceptionHandler(AuthorizationDeniedException.class)
    public ResponseEntity<ApiErrorResponse> handleAuthorizationDenied(AuthorizationDeniedException exception) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "FORBIDDEN",
                                exception.getMessage() == null ? "Access denied" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    // The class-level javadoc on WorkflowAuthorizationDeniedException already documented this as
    // mapping to 403 WORKFLOW_ACCESS_DENIED, but the handler was never actually added -- it fell
    // through to the generic Exception handler below, surfacing as a vague 500 "Unexpected server
    // error" instead of the real denial reason (found while verifying a SoD permission fix: an
    // admin-role cancel-revision attempt was correctly rejected server-side, but the response hid
    // why).
    @ExceptionHandler(WorkflowAuthorizationDeniedException.class)
    public ResponseEntity<ApiErrorResponse> handleWorkflowAuthorizationDenied(WorkflowAuthorizationDeniedException exception) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "WORKFLOW_ACCESS_DENIED",
                                exception.getMessage() == null ? "Access denied" : exception.getMessage(),
                                List.of()
                        )
                ));
    }

    // An unknown route is a client error, not a server fault; without this it fell through to the
    // generic handler below and was reported (and alerted on) as HTTP 500.
    @ExceptionHandler({org.springframework.web.servlet.resource.NoResourceFoundException.class,
            org.springframework.web.servlet.NoHandlerFoundException.class})
    public ResponseEntity<ApiErrorResponse> handleUnknownRoute(Exception exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody("NOT_FOUND", "Resource not found", List.of())
                ));
    }

    /**
     * The client closed the connection while an event stream or a long download was being written (a tab
     * closed, a navigation). There is nobody to answer and nothing wrong on the server; before this it was
     * logged as an unhandled ERROR with a stack trace on every closed event stream.
     */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    public void handleClientGone(AsyncRequestNotUsableException exception) {
        log.debug("Client closed the connection: {}", exception.getMessage());
    }

    /**
     * An event stream or another async request reached its timeout (for example the SSE emitter's
     * bounded lifetime). The container has already ended the request; there is nobody to answer and
     * nothing wrong on the server, so this must not be logged as an unhandled 500.
     */
    @ExceptionHandler(AsyncRequestTimeoutException.class)
    public void handleAsyncTimeout(AsyncRequestTimeoutException exception) {
        log.debug("Async request timed out: {}", exception.getMessage());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleUnexpected(Exception exception) {
        log.error("Unhandled exception while processing request", exception);
        // JSON is set explicitly: an export or an event stream has already chosen its own content type
        // (xlsx, text/event-stream), and with no JSON converter for that type the error body could not
        // be written at all (HttpMessageNotWritableException) and the client got an empty answer.
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ApiErrorResponse(
                        new ApiErrorResponse.ErrorBody(
                                "INTERNAL_ERROR",
                                "Unexpected server error",
                                List.of()
                        )
                ));
    }

    private ApiErrorResponse.ErrorDetail toDetail(FieldError fieldError) {
        return new ApiErrorResponse.ErrorDetail(fieldError.getField(), fieldError.getDefaultMessage());
    }

    private ApiErrorResponse.ErrorDetail toDetail(ConstraintViolation<?> violation) {
        String path = violation.getPropertyPath() == null ? null : violation.getPropertyPath().toString();
        return new ApiErrorResponse.ErrorDetail(path, violation.getMessage());
    }

    private ApiErrorResponse.ErrorDetail toDetail(RevisionWorkspaceValidationIssue issue) {
        String field = "items[" + (issue.itemOrder() == null ? 0 : issue.itemOrder()) + "]"
                + (issue.field() == null ? "" : "." + issue.field());
        String message = issue.message();
        UUID traceDocumentId = issue.documentId() != null ? issue.documentId() : issue.parentDocumentId();
        if (traceDocumentId != null) {
            message = "[" + traceDocumentId + "] " + message;
        }
        return new ApiErrorResponse.ErrorDetail(field, message);
    }

    private static final java.util.regex.Pattern TOO_LONG = java.util.regex.Pattern.compile("value too long for type character varying\\((\\d+)\\)");

    /** A text longer than its column is the sender's to shorten, not a conflict of records: the answer says the limit. */
    private String tooLongMessage(DataIntegrityViolationException exception) {
        Throwable cause = exception.getMostSpecificCause();
        java.util.regex.Matcher limit = TOO_LONG.matcher(String.valueOf(cause.getMessage()));
        return limit.find() ? "TEXT_TOO_LONG: A text is longer than allowed (at most " + limit.group(1) + " characters). Shorten it and try again." : null;
    }

    private String resolveDataIntegrityMessage(DataIntegrityViolationException exception) {
        String message = exception.getMostSpecificCause() == null
                ? exception.getMessage()
                : exception.getMostSpecificCause().getMessage();
        if (message != null && message.contains("uq_document_workflow_participant")) {
            return "Document participant list contains duplicated users for the same role";
        }
        if (message != null && message.contains("uq_document_relation")) {
            return "Document relationship list contains duplicated documents";
        }
        return "Unable to save data because it violates database constraints";
    }
}
