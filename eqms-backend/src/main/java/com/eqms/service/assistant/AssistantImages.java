package com.eqms.service.assistant;

import com.eqms.service.ClamAvScanService;
import com.eqms.service.ai.AiProviderClient;
import org.springframework.stereotype.Component;

import java.util.Base64;
import java.util.List;
import java.util.Objects;

/** An image a person adds to a question. The kind is read from its first bytes, never from what the browser says, and it is scanned like every other upload. */
@Component
public class AssistantImages {
    static final int MAX_BYTES = 4 * 1024 * 1024;

    private final ClamAvScanService scanner;

    public AssistantImages(ClamAvScanService scanner) {
        this.scanner = scanner;
    }

    public List<AiProviderClient.Image> acceptAll(List<String> encoded) {
        if (encoded == null || encoded.isEmpty()) return List.of();
        AssistantFiles.checkCount(encoded.size(), 0);
        return encoded.stream().map(this::accept).filter(Objects::nonNull).toList();
    }

    /** Null when no image came. */
    public AiProviderClient.Image accept(String base64) {
        if (base64 == null || base64.isBlank()) return null;
        // the length is checked before decoding, so an oversized text is not turned into bytes first
        if (base64.length() > MAX_BYTES / 3 * 4 + 8) throw new IllegalArgumentException("The image is larger than 4 MB");
        byte[] data;
        try {
            data = Base64.getDecoder().decode(base64);
        } catch (IllegalArgumentException invalid) {
            throw new IllegalArgumentException("The image could not be read");
        }
        if (data.length > MAX_BYTES) throw new IllegalArgumentException("The image is larger than 4 MB");
        String type = typeOf(data);
        if (type == null) throw new IllegalArgumentException("Only PNG, JPEG and WebP images are accepted");
        if (!scanner.scan(data).clean()) throw new IllegalArgumentException("The image was refused by the virus scan");
        return new AiProviderClient.Image(type, data);
    }

    private static String typeOf(byte[] d) {
        if (d.length > 8 && (d[0] & 0xFF) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return "image/png";
        if (d.length > 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (d.length > 12 && d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P') return "image/webp";
        return null;
    }
}
