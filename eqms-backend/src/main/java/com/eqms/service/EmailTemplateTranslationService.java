package com.eqms.service;

import com.eqms.entity.EmailTemplate;
import com.eqms.repository.UserAccountRepository;
import com.eqms.repository.UserLocalizationPreferenceRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The Vietnamese wording supplied for the legacy e-mail messages (email_templates).
 * The wording is used only when the recipient chose Vietnamese and the English wording is
 * exactly the one the translation was written for; otherwise the English wording is sent.
 */
@Service
public class EmailTemplateTranslationService {
    private static final Logger log = LoggerFactory.getLogger(EmailTemplateTranslationService.class);
    static final String RESOURCE = "email-template-translations-vi.json";
    public static final String TRANSLATED = "TRANSLATED";
    public static final String OUTDATED = "OUTDATED";
    public static final String NOT_TRANSLATED = "NOT_TRANSLATED";

    public record Supplied(String type, String name, String english, String subject, String content) {}
    public record Wording(String subject, String content) {}

    private final ObjectMapper mapper;
    private final UserAccountRepository userAccounts;
    private final UserLocalizationPreferenceRepository preferences;
    private volatile Map<String, Supplied> suppliedByKey;

    public EmailTemplateTranslationService(ObjectMapper mapper, UserAccountRepository userAccounts,
                                           UserLocalizationPreferenceRepository preferences) {
        this.mapper = mapper;
        this.userAccounts = userAccounts;
        this.preferences = preferences;
    }

    public String status(EmailTemplate template) {
        Supplied supplied = supplied(template);
        if (supplied == null) return NOT_TRANSLATED;
        return supplied.english().equals(fingerprint(template.getSubject(), template.getContent())) ? TRANSLATED : OUTDATED;
    }

    /** The Vietnamese wording for this recipient, or null when English is to be used. */
    public Wording forRecipient(EmailTemplate template, String recipientEmail) {
        if (template == null || recipientEmail == null || recipientEmail.isBlank()) return null;
        try {
            return userAccounts.findByEmailIgnoreCase(recipientEmail.trim())
                    .filter(user -> user.getId() != null)
                    .filter(user -> preferences.findById(user.getId()).map(p -> "vi".equalsIgnoreCase(p.getLanguage())).orElse(false))
                    .map(user -> supplied(template))
                    .filter(s -> s.english().equals(fingerprint(template.getSubject(), template.getContent())))
                    .map(s -> new Wording(s.subject(), s.content()))
                    .orElse(null);
        } catch (RuntimeException failure) {
            log.debug("The Vietnamese wording of e-mail template '{}' was not read; English is used", template.getName(), failure);
            return null;
        }
    }

    private Supplied supplied(EmailTemplate template) {
        if (template == null) return null;
        return load().get(key(template.getType(), template.getName()));
    }

    private static String key(String type, String name) {
        return Objects.toString(type, "").trim() + "|" + Objects.toString(name, "").trim();
    }

    public static String fingerprint(String subject, String content) {
        String text = Objects.toString(subject, "") + "\u0001" + Objects.toString(content, "");
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private Map<String, Supplied> load() {
        Map<String, Supplied> current = suppliedByKey;
        if (current != null) return current;
        synchronized (this) {
            if (suppliedByKey != null) return suppliedByKey;
            Map<String, Supplied> loaded = new LinkedHashMap<>();
            try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
                List<Supplied> rows = mapper.readValue(in, new TypeReference<List<Supplied>>() {});
                for (Supplied row : rows) {
                    if (row.type() != null && row.name() != null && row.subject() != null && row.content() != null) {
                        loaded.put(key(row.type(), row.name()), row);
                    }
                }
            } catch (java.io.IOException failure) {
                log.warn("The supplied Vietnamese wording of e-mail messages could not be read", failure);
            }
            suppliedByKey = Map.copyOf(loaded);
            return suppliedByKey;
        }
    }
}
