package com.eqms.service.ai;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.util.AuditChanges;
import com.eqms.util.ConfigurationAuditPage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The AI service writes the answers of the assistant. What it is told comes from AssistantKnowledge; it never acts. The assistant works only while it is
 * turned on and a default provider with a model (and a key, where the service needs one) is set up. The question, the earlier turns of the conversation,
 * the description of the system and, when allowed, an image leave the server.
 */
@Service
public class AiAssistantService {
    private static final Logger log = LoggerFactory.getLogger(AiAssistantService.class);
    /** Room for a model that thinks before it writes. */
    private static final int MAX_ANSWER_TOKENS = 8000;

    public record Settings(boolean enabled, int dailyLimit, int timeoutSeconds, boolean imagesAllowed, boolean screenAllowed, boolean recordsAllowed,
                           boolean documentsAllowed, boolean filesAllowed, boolean lookupsAllowed) {
        public Settings(boolean enabled, int dailyLimit, int timeoutSeconds, boolean imagesAllowed, boolean screenAllowed) {
            this(enabled, dailyLimit, timeoutSeconds, imagesAllowed, screenAllowed, false, false, false, false);
        }
    }

    public enum Outcome { ANSWERED, NOT_CONFIGURED, LIMIT_REACHED, FAILED }

    public record Reply(Outcome outcome, String text) {}

    public record Totals(long questions, long inputTokens, long outputTokens) {}

    public record Day(java.time.LocalDate date, long tokens, long runs) {}

    /** daily: the last 30 days, only the days with a question. */
    public record Usage(Totals today, Totals last30Days, Totals allTime, List<Day> daily) {}

    private static final String TODAY = "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";

    private final JdbcTemplate jdbc;
    private final AiProviderService providers;
    private final AiProviderClient client;
    private final AuditTrailService audit;

    public AiAssistantService(JdbcTemplate jdbc, AiProviderService providers, AiProviderClient client, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.providers = providers;
        this.client = client;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public Settings settings() {
        return jdbc.queryForObject("SELECT enabled,daily_limit,timeout_seconds,images_allowed,screen_allowed,records_allowed,documents_allowed,files_allowed,lookups_allowed FROM ai_assistant_settings WHERE id",
                (rs, row) -> new Settings(rs.getBoolean(1), rs.getInt(2), rs.getInt(3), rs.getBoolean(4), rs.getBoolean(5), rs.getBoolean(6), rs.getBoolean(7), rs.getBoolean(8), rs.getBoolean(9)));
    }

    @Transactional
    public Settings save(UserAccount actor, Settings next) {
        if (next == null || next.dailyLimit() < 1 || next.dailyLimit() > 500) throw new IllegalArgumentException("The daily limit must be from 1 to 500");
        if (next.timeoutSeconds() < 3 || next.timeoutSeconds() > 60) throw new IllegalArgumentException("The waiting time must be from 3 to 60 seconds");
        Settings before = settings();
        if (next.equals(before)) return before;
        jdbc.update("UPDATE ai_assistant_settings SET enabled=?,daily_limit=?,timeout_seconds=?,images_allowed=?,screen_allowed=?,records_allowed=?,documents_allowed=?,files_allowed=?,lookups_allowed=? WHERE id",
                next.enabled(), next.dailyLimit(), next.timeoutSeconds(), next.imagesAllowed(), next.screenAllowed(),
                next.recordsAllowed(), next.documentsAllowed(), next.filesAllowed(), next.lookupsAllowed());
        audit.logAs(actor, ConfigurationAuditPage.INTEGRATIONS.entityType(), "AI help of the assistant", UUID.fromString("00000000-0000-0000-0000-000000000001"),
                "SYSTEM_CONFIGURATION_UPDATED", null, null, "AI help of the assistant updated", AuditChanges.diff(audited(before), audited(next)));
        return next;
    }

    private static Map<String, Object> audited(Settings settings) {
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("AI help", settings.enabled() ? "Enabled" : "Disabled");
        fields.put("Questions per person per day", String.valueOf(settings.dailyLimit()));
        fields.put("Waiting time (seconds)", String.valueOf(settings.timeoutSeconds()));
        fields.put("Images sent to the AI service", settings.imagesAllowed() ? "Allowed" : "Not allowed");
        fields.put("Screen contents sent to the AI service", settings.screenAllowed() ? "Allowed" : "Not allowed");
        fields.put("Open records sent to the AI service", settings.recordsAllowed() ? "Allowed" : "Not allowed");
        fields.put("Document passages sent to the AI service", settings.documentsAllowed() ? "Allowed" : "Not allowed");
        fields.put("File contents sent to the AI service", settings.filesAllowed() ? "Allowed" : "Not allowed");
        fields.put("Data read for the AI service with the permissions of the person asking", settings.lookupsAllowed() ? "Allowed" : "Not allowed");
        return fields;
    }

    /** Whether the assistant can answer now (the daily limit apart). */
    public boolean ready() {
        try {
            Settings settings = settings();
            return settings.enabled() && providers.assistantTarget(settings.timeoutSeconds()).isPresent();
        } catch (AiCallException unreadable) {
            return false;
        }
    }

    /** Whether data of the system would be read for a question and sent to an AI service now. */
    public boolean lookupsReady() {
        return ready() && settings().lookupsAllowed();
    }

    /** Whether the words of an attached file would be sent to an AI service now. */
    public boolean filesReady() {
        return ready() && settings().filesAllowed();
    }

    /** Whether an image would be sent to an AI service now. */
    public boolean imagesReady() {
        return ready() && settings().imagesAllowed();
    }

    /** Whether the text of a screen would be sent to an AI service now. */
    public boolean screenReady() {
        return ready() && settings().screenAllowed();
    }

    /** Whether what the open record says would be sent to an AI service now. */
    public boolean recordsReady() {
        return ready() && settings().recordsAllowed();
    }

    /** Whether passages of documents would be sent to an AI service now. */
    public boolean documentsReady() {
        return ready() && settings().documentsAllowed();
    }

    /** The model the assistant answers with, or null when there is none. */
    public String model() {
        try {
            return providers.assistantTarget(settings().timeoutSeconds()).map(AiProviderClient.Target::model).orElse(null);
        } catch (AiCallException unreadable) {
            return null;
        }
    }

    /** Never throws. onText: the parts of the answer as the service writes them. */
    public Reply converse(UserAccount user, String system, List<AiProviderClient.Exchange> history, String question, List<AiProviderClient.Image> images,
                          java.util.function.Consumer<String> onText) {
        return call(user, system, history, question, images, onText, true);
    }

    /** A further call for the same question, after data was read for it: it does not count against the daily limit again. */
    public Reply continueQuestion(UserAccount user, String system, List<AiProviderClient.Exchange> history, String question, List<AiProviderClient.Image> images,
                                  java.util.function.Consumer<String> onText) {
        return call(user, system, history, question, images, onText, false);
    }

    private Reply call(UserAccount user, String system, List<AiProviderClient.Exchange> history, String question, List<AiProviderClient.Image> images,
                       java.util.function.Consumer<String> onText, boolean newQuestion) {
        try {
            Settings settings = settings();
            if (!settings.enabled() || (!images.isEmpty() && !settings.imagesAllowed())) return new Reply(Outcome.NOT_CONFIGURED, "");
            var target = providers.assistantTarget(settings.timeoutSeconds());
            if (target.isEmpty()) return new Reply(Outcome.NOT_CONFIGURED, "");
            if (newQuestion && !countOneCall(user.getId(), settings.dailyLimit())) return new Reply(Outcome.LIMIT_REACHED, "");
            var completion = client.converse(target.get(), system, history, question, images, MAX_ANSWER_TOKENS, onText);
            countTokens(target.get().model(), completion, newQuestion);
            return completion.text().isBlank() ? new Reply(Outcome.FAILED, "") : new Reply(Outcome.ANSWERED, completion.text());
        } catch (AiCallException failed) {
            log.warn("The AI service did not answer the assistant: {}", failed.getMessage());
            return new Reply(Outcome.FAILED, "");
        } catch (RuntimeException failed) {
            log.warn("The assistant could not use the AI service: {}", failed.getClass().getSimpleName());
            return new Reply(Outcome.FAILED, "");
        }
    }

    private void countTokens(String model, AiProviderClient.Completion completion, boolean newQuestion) {
        jdbc.update("INSERT INTO ai_assistant_token_usage(usage_date,model,calls,input_tokens,output_tokens) VALUES (" + TODAY + ",?,?,?,?) "
                + "ON CONFLICT (usage_date,model) DO UPDATE SET calls=ai_assistant_token_usage.calls+EXCLUDED.calls, "
                + "input_tokens=ai_assistant_token_usage.input_tokens+EXCLUDED.input_tokens, output_tokens=ai_assistant_token_usage.output_tokens+EXCLUDED.output_tokens",
                model, newQuestion ? 1 : 0, completion.inputTokens(), completion.outputTokens());
    }

    /** What the answered questions have used, added up by this system. */
    @Transactional(readOnly = true)
    public Usage usage() {
        List<Day> daily = jdbc.query("SELECT usage_date, sum(input_tokens+output_tokens), sum(calls) FROM ai_assistant_token_usage WHERE usage_date > " + TODAY
                        + " - 30 GROUP BY usage_date ORDER BY usage_date", (rs, row) -> new Day(rs.getDate(1).toLocalDate(), rs.getLong(2), rs.getLong(3)));
        return new Usage(totals("usage_date = " + TODAY), totals("usage_date > " + TODAY + " - 30"), totals("true"), daily);
    }

    /** where: one of the three fixed conditions above, never anything typed. */
    private Totals totals(String where) {
        return jdbc.queryForObject("SELECT coalesce(sum(calls),0), coalesce(sum(input_tokens),0), coalesce(sum(output_tokens),0) FROM ai_assistant_token_usage WHERE " + where,
                (rs, row) -> new Totals(rs.getLong(1), rs.getLong(2), rs.getLong(3)));
    }

    /** One statement, so two questions at once cannot pass the limit. */
    private boolean countOneCall(UUID userId, int limit) {
        return !jdbc.queryForList("INSERT INTO ai_assistant_usage(user_id,usage_date,calls) VALUES (?,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,1) "
                + "ON CONFLICT (user_id,usage_date) DO UPDATE SET calls=ai_assistant_usage.calls+1 WHERE ai_assistant_usage.calls<? RETURNING calls",
                Integer.class, userId, limit).isEmpty();
    }
}
