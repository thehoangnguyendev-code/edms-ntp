package com.eqms.util;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** The device of a session: what the application sends first, then Client Hints, then the User-Agent; always one clean short line. */
class DeviceDescriptionsTest {

    private static final String EDGE_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

    @Test
    void theDescriptionTheApplicationSendsWins() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("User-Agent", EDGE_WINDOWS);
        request.addHeader(DeviceDescriptions.HEADER, "Microsoft%20Edge%20131%20%C2%B7%20Windows%2011");
        assertEquals("Microsoft Edge 131 · Windows 11", DeviceDescriptions.fromRequest(request));
        assertEquals("Microsoft Edge 131 · Windows 11", DeviceDescriptions.sentBy(request));
    }

    @Test
    void clientHintsTellWindows11AndThePhoneModel() {
        MockHttpServletRequest windows = new MockHttpServletRequest();
        windows.addHeader("Sec-CH-UA-Platform", "\"Windows\"");
        windows.addHeader("Sec-CH-UA-Platform-Version", "\"15.0.0\"");
        windows.addHeader("Sec-CH-UA", "\"Microsoft Edge\";v=\"131\", \"Chromium\";v=\"131\", \"Not_A Brand\";v=\"24\"");
        assertEquals("Microsoft Edge 131 · Windows 11", DeviceDescriptions.fromRequest(windows));

        MockHttpServletRequest phone = new MockHttpServletRequest();
        phone.addHeader("Sec-CH-UA-Platform", "\"Android\"");
        phone.addHeader("Sec-CH-UA-Platform-Version", "\"14.0.0\"");
        phone.addHeader("Sec-CH-UA-Model", "\"SM-S918B\"");
        phone.addHeader("Sec-CH-UA", "\"Google Chrome\";v=\"131\", \"Chromium\";v=\"131\", \"Not_A Brand\";v=\"24\"");
        assertEquals("Google Chrome 131 · Android 14 · SM-S918B", DeviceDescriptions.fromRequest(phone));
        assertEquals("Windows 10", DeviceDescriptions.platformName("Windows", "10.0.0"));
        assertEquals("macOS 14.5", DeviceDescriptions.platformName("macOS", "14.5.0"));
    }

    @Test
    void theUserAgentAloneGivesBrowserAndVersions() {
        assertEquals("Microsoft Edge 131 · Windows", DeviceDescriptions.describe(EDGE_WINDOWS));
        assertEquals("Safari 17 · iPhone · iOS 17.5", DeviceDescriptions.describe("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"));
        assertEquals("Mozilla Firefox 133 · Windows", DeviceDescriptions.describe("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"));
        assertEquals("Google Chrome 131 · Android 13 · Pixel 7", DeviceDescriptions.describe("Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"));
        assertEquals("Google Chrome 131 · Android 10", DeviceDescriptions.describe("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"));
        assertEquals("Python script", DeviceDescriptions.describe("Python-urllib/3.13"));
        assertNull(DeviceDescriptions.describe(" "));
        assertEquals("Unknown Device", DeviceDescriptions.forSession(null, null));
        assertEquals("Laptop", DeviceDescriptions.forSession("Laptop", EDGE_WINDOWS));
    }

    @Test
    void whatTheClientSendsIsOneShortPrintableLine() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(DeviceDescriptions.HEADER, "Edge%0D%0AX-Injected:%201" + "a".repeat(300));
        String device = DeviceDescriptions.fromRequest(request);
        assertEquals(120, device.length());
        assertEquals(-1, device.indexOf('\n'));
        MockHttpServletRequest blank = new MockHttpServletRequest();
        blank.addHeader(DeviceDescriptions.HEADER, "%20%20");
        assertNull(DeviceDescriptions.sentBy(blank));
    }
}
