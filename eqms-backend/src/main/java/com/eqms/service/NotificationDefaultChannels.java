package com.eqms.service;

/**
 * The channels a notification is sent on when it is created: every one the event can be sent on, so no notification is left without its in-app notice or its e-mail
 * (owner request 2026-12-13, which replaces the list of 2026-11-12 that kept the information notices in-app only). The account e-mails that carry a secret are
 * e-mail only (NotificationMandatoryEvents). An administrator changes the channels of each event in the Notifications Administration.
 */
public final class NotificationDefaultChannels {

    private NotificationDefaultChannels() {
    }

    public static String of(String supportedChannels) {
        return supportedChannels != null && supportedChannels.contains("EMAIL") ? "IN_APP,EMAIL" : "IN_APP";
    }
}
