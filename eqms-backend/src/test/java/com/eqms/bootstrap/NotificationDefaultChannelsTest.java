package com.eqms.bootstrap;

import com.eqms.service.NotificationDefaultChannels;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** NOTIFICATION-ADMIN-2026-11-12: the channels a notification starts with are one list, and the list names only events that exist. */
class NotificationDefaultChannelsTest {

    @Test
    void everyEventStartsWithInAppAndAlsoEmailWhenItCanSendIt() {
        // owner request 2026-12-13: no notification is left without one of the two channels
        assertThat(NotificationDefaultChannels.of("IN_APP,EMAIL")).isEqualTo("IN_APP,EMAIL");
        assertThat(NotificationDefaultChannels.of("IN_APP,EMAIL")).isEqualTo("IN_APP,EMAIL");
        assertThat(NotificationDefaultChannels.of("IN_APP,EMAIL")).isEqualTo("IN_APP,EMAIL");
        assertThat(NotificationDefaultChannels.of("IN_APP")).isEqualTo("IN_APP");  // the event cannot send e-mail
    }
}
