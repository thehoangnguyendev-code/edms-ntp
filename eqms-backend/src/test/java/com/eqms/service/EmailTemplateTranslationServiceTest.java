package com.eqms.service;

import com.eqms.entity.EmailTemplate;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class EmailTemplateTranslationServiceTest {

    @Test
    void everySuppliedEmailMessageTranslationHasSubjectContentAndFingerprint() throws Exception {
        try (InputStream in = getClass().getClassLoader().getResourceAsStream(EmailTemplateTranslationService.RESOURCE)) {
            assertNotNull(in);
            List<EmailTemplateTranslationService.Supplied> rows = new ObjectMapper().readValue(in,
                    new TypeReference<List<EmailTemplateTranslationService.Supplied>>() {});
            assertEquals(24, rows.size());
            for (EmailTemplateTranslationService.Supplied row : rows) {
                assertTrue(row.subject() != null && !row.subject().isBlank(), row.type() + " subject");
                assertTrue(row.content() != null && !row.content().isBlank(), row.type() + " content");
                assertEquals(64, row.english().length(), row.type() + " fingerprint");
            }
        }
    }

    @Test
    void aTemplateWithoutSuppliedWordingIsNotTranslated() {
        EmailTemplateTranslationService service = new EmailTemplateTranslationService(new ObjectMapper(),
                mock(com.eqms.repository.UserAccountRepository.class),
                mock(com.eqms.repository.UserLocalizationPreferenceRepository.class));
        EmailTemplate template = new EmailTemplate();
        template.setType("unknown");
        template.setName("Unknown");
        template.setSubject("Subject");
        template.setContent("<p>Body</p>");

        assertEquals(EmailTemplateTranslationService.NOT_TRANSLATED, service.status(template));
        assertFalse(service.fingerprint(template.getSubject(), template.getContent()).isBlank());
    }
}
