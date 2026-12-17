package com.eqms.event;

import java.util.UUID;

/** A job assignment (APD.0024) became Effective: every signature is in, so the final PDF can be made. Published inside the acceptance and handled after it commits. */
public record TrainingJobAcceptedEvent(UUID assignmentId, UUID actorId) {}
