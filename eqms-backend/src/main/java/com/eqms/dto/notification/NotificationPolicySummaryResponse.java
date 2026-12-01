package com.eqms.dto.notification;

import java.time.Instant;

public record NotificationPolicySummaryResponse(
        String eventCode,
        String name,
        String description,
        String module,
        String priority,
        String supportedChannels,
        String policyStatus,
        String enabledChannels,
        boolean escalationEnabled,
        Instant updatedAt,
        /** The e-mail of this notification can be held until a time of the day: it can be sent by e-mail and is not an account e-mail that is always sent at once. */
        boolean sendTimeConfigurable,
        /** HH:mm from which the e-mail goes out; null = at once (or not configurable). */
        String sendFromTime
) {
    public NotificationPolicySummaryResponse(String eventCode, String name, String description, String module, String priority, String supportedChannels,
                                             String policyStatus, String enabledChannels, boolean escalationEnabled, Instant updatedAt) {
        this(eventCode, name, description, module, priority, supportedChannels, policyStatus, enabledChannels, escalationEnabled, updatedAt, false, null);
    }
}
