package com.eqms.service.ai;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;

/** Which addresses the server is willing to call for an AI provider. Syntax is checked when saved; where the name points is checked before every call. */
final class AiEndpointGuard {
    private AiEndpointGuard() {
    }

    /** The address to keep: the service's own one for a fixed preset (whatever was typed), else the typed one, checked and without a trailing slash. */
    static String normalize(AiProviderPreset preset, String typed) {
        if (!preset.addressEditable()) return preset.defaultBaseUrl();
        String text = typed == null ? "" : typed.trim().replaceAll("/+$", "");
        if (text.isEmpty()) throw new IllegalArgumentException("Enter the address of the AI service");
        if (text.length() > 300) throw new IllegalArgumentException("The address is too long");
        URI uri;
        try {
            uri = URI.create(text);
        } catch (IllegalArgumentException invalid) {
            throw new IllegalArgumentException("The address is not a valid URL");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(java.util.Locale.ROOT);
        if ((!scheme.equals("http") && !scheme.equals("https")) || uri.getHost() == null) {
            throw new IllegalArgumentException("The address must start with http:// or https:// and name a server");
        }
        if (uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("The address must not hold a user name, a query or a fragment");
        }
        if (preset.address() == AiProviderPreset.Address.OWN_PUBLIC && !scheme.equals("https")) {
            throw new IllegalArgumentException("The address must use HTTPS");
        }
        return text;
    }

    static void checkBeforeCall(AiProviderPreset preset, String baseUrl) throws AiCallException {
        URI uri = URI.create(baseUrl);
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(uri.getHost().replaceAll("^\\[|]$", ""));
        } catch (UnknownHostException unknown) {
            throw new AiCallException("The server name cannot be found");
        }
        for (InetAddress address : addresses) {
            // 169.254.x.x holds the credentials service of cloud machines
            if (address.isLinkLocalAddress() || address.isAnyLocalAddress() || address.isMulticastAddress()) {
                throw new AiCallException("The server may not call this address");
            }
            boolean internal = isInternal(address);
            if (internal && preset.address() != AiProviderPreset.Address.OWN_INTERNAL) {
                throw new AiCallException("This provider cannot point at an address inside the company network");
            }
            if (!internal && "http".equalsIgnoreCase(uri.getScheme())) {
                throw new AiCallException("Use HTTPS: the API key would cross a public network unprotected");
            }
        }
    }

    private static boolean isInternal(InetAddress address) {
        if (address.isLoopbackAddress() || address.isSiteLocalAddress()) return true;
        byte[] bytes = address.getAddress();
        if (address instanceof Inet6Address) return (bytes[0] & 0xfe) == 0xfc; // fc00::/7
        return (bytes[0] & 0xff) == 100 && (bytes[1] & 0xc0) == 64; // 100.64.0.0/10
    }
}
