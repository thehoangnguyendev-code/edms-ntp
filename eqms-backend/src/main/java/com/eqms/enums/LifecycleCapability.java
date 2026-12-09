package com.eqms.enums;

/**
 * Capabilities governed by lifecycle state policies (additive ALLOW-only, ANY-actor-scope model).
 * Only PREVIEW (the review snapshot of a revision) is read by a check today. The Document Master actions CANCEL and OBSOLETE moved to
 * workflow_action_policies in V955, and the VIEW rows, which no check read, were removed; the two values below stay until the table is retired.
 */
public enum LifecycleCapability {
    PREVIEW,
    EDIT_METADATA,
    OBSOLETE,
    CANCEL
}
