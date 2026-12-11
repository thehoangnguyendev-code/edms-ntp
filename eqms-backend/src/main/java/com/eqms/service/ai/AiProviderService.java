package com.eqms.service.ai;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.IntegrationCheckService;
import com.eqms.util.AuditChanges;
import com.eqms.util.ConfigurationAuditPage;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The AI provider accounts of Configuration > Integrations > API Key (AI-PROVIDERS-2026-12-10). The API key goes in and is never given back: screens and
 * audit records only know that one is saved and its last four characters.
 */
@Service
public class AiProviderService {
    private static final UUID CONFIGURATION_AUDIT_ENTITY_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final String AUDIT_ACTION = "SYSTEM_CONFIGURATION_UPDATED";
    private static final int MAX_NAME = 80;
    private static final int MAX_MODEL = 120;
    private static final int MAX_KEY = 500;

    /** What a screen sends. A null or blank apiKey keeps the saved one. */
    public record Input(String name, String preset, String baseUrl, String model, String apiKey, Boolean enabled) {}

    public record View(UUID id, String name, String preset, String presetLabel, String baseUrl, String model, boolean hasKey, String keyHint,
                       Instant keyChangedAt, boolean enabled, boolean isDefault, String subject, IntegrationCheckService.Check lastTest) {}

    /** An account with its sealed key, for the server only. */
    record Stored(View view, String keyCiphertext) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final AiKeyCipher cipher;
    private final AiProviderClient client;
    private final AuditTrailService audit;

    public AiProviderService(JdbcTemplate jdbc, ObjectMapper mapper, AiKeyCipher cipher, AiProviderClient client, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.cipher = cipher;
        this.client = client;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<View> list() {
        return select("ORDER BY p.is_default DESC, lower(p.name)").stream().map(Stored::view).toList();
    }

    @Transactional
    public View create(UserAccount actor, Input input) {
        AiProviderPreset preset = AiProviderPreset.of(required(input).preset());
        String name = name(input.name(), null);
        String baseUrl = AiEndpointGuard.normalize(preset, input.baseUrl());
        String model = model(input.model());
        String apiKey = key(input.apiKey());
        if (apiKey == null && preset.keyRequired()) throw new IllegalArgumentException("Enter the API key");
        UUID id = UUID.randomUUID();
        // the first account is the one the assistant uses, so there is nothing more to choose
        boolean first = jdbc.queryForObject("SELECT count(*) FROM ai_provider", Integer.class) == 0;
        jdbc.update("INSERT INTO ai_provider(id,name,preset,base_url,model,key_ciphertext,key_hint,key_changed_at,enabled,is_default) "
                        + "VALUES (?,?,?,?,?,?,?,CASE WHEN ? THEN now() END,?,?)",
                id, name, preset.name(), baseUrl, model, apiKey == null ? null : cipher.seal(id, baseUrl, apiKey), hint(apiKey), apiKey != null,
                input.enabled() == null || input.enabled(), first);
        View saved = require(id).view();
        record(actor, saved, "AI provider added", null, saved, null, saved.keyHint());
        return saved;
    }

    @Transactional
    public View update(UserAccount actor, UUID id, Input input) {
        Stored before = require(id);
        AiProviderPreset preset = AiProviderPreset.of(required(input).preset());
        String name = name(input.name(), id);
        String baseUrl = AiEndpointGuard.normalize(preset, input.baseUrl());
        String model = model(input.model());
        String apiKey = key(input.apiKey());
        boolean moved = !baseUrl.equals(before.view().baseUrl()) || !preset.name().equals(before.view().preset());
        // otherwise a person could point the saved key at a server of their own and receive it
        if (moved && apiKey == null && before.keyCiphertext() != null && preset.keyRequired()) {
            throw new IllegalArgumentException("The provider or its address changed: enter the API key again");
        }
        if (apiKey == null && preset.keyRequired() && before.keyCiphertext() == null) throw new IllegalArgumentException("Enter the API key");
        boolean replace = apiKey != null;
        boolean drop = moved && !replace && before.keyCiphertext() != null;
        String sealed = replace ? cipher.seal(id, baseUrl, apiKey) : drop ? null : before.keyCiphertext();
        String keyHint = replace ? hint(apiKey) : drop ? null : before.view().keyHint();
        // a test of the old setup says nothing about the new one
        boolean retest = moved || replace || !java.util.Objects.equals(model, before.view().model());
        jdbc.update("UPDATE ai_provider SET name=?,preset=?,base_url=?,model=?,key_ciphertext=?,key_hint=?,"
                        + "key_changed_at=CASE WHEN ? THEN now() ELSE key_changed_at END,enabled=?,updated_at=now() WHERE id=?",
                name, preset.name(), baseUrl, model, sealed, keyHint, replace || drop,
                input.enabled() == null ? before.view().enabled() : input.enabled(), id);
        if (retest) {
            jdbc.update("UPDATE ai_provider SET last_test_success=NULL,last_test_message=NULL,last_test_steps=NULL,last_tested_at=NULL,last_tested_by=NULL WHERE id=?", id);
        }
        View saved = require(id).view();
        record(actor, saved, "AI provider updated", before.view(), saved, replace || drop ? before.view().keyHint() : null, replace || drop ? saved.keyHint() : null);
        return saved;
    }

    @Transactional
    public void delete(UserAccount actor, UUID id) {
        Stored before = require(id);
        jdbc.update("DELETE FROM ai_provider WHERE id=?", id);
        record(actor, before.view(), "AI provider removed", before.view(), null, before.view().keyHint(), null);
    }

    /** The account the assistant asks. */
    @Transactional
    public View useForAssistant(UserAccount actor, UUID id) {
        View before = require(id).view();
        if (before.isDefault()) return before;
        if (!before.enabled()) throw new IllegalArgumentException("Turn the provider on before the assistant can use it");
        jdbc.update("UPDATE ai_provider SET is_default=false,updated_at=now() WHERE is_default");
        jdbc.update("UPDATE ai_provider SET is_default=true,updated_at=now() WHERE id=?", id);
        View saved = require(id).view();
        record(actor, saved, "AI provider chosen for the assistant", before, saved, null, null);
        return saved;
    }

    /** The model ids the service offers to this account, for the choice in the form. */
    public List<String> models(UUID id) {
        Stored stored = require(id);
        try {
            return client.models(target(stored, 20)).stream().sorted().limit(500).toList();
        } catch (AiCallException failed) {
            throw new IllegalArgumentException(failed.getMessage());
        }
    }

    /** Tries the saved account: the address and key, the model, and one short answer. Not in a transaction: it waits on another server. */
    public View test(UserAccount actor, UUID id) {
        Stored stored = require(id);
        List<IntegrationCheckService.Step> steps = new ArrayList<>();
        String failure = null;
        List<String> models = null;
        AiProviderClient.Target target = null;
        try {
            target = target(stored, 30);
            models = client.models(target);
            steps.add(step("reach", "Address and API key", "OK", "The service accepted the call"));
        } catch (AiCallException failed) {
            // some services have no list of models; the short answer below then decides
            if (failed.status() == 404) {
                steps.add(step("reach", "Address and API key", "NOT_CHECKED", "This service has no list of models"));
            } else {
                failure = failed.getMessage();
                steps.add(step("reach", "Address and API key", "FAILED", failure));
            }
        }
        String model = stored.view().model();
        if (failure == null) {
            if (model == null) {
                steps.add(step("model", "Model", "NOT_CHECKED", "No model is chosen yet"));
            } else if (models == null || models.isEmpty()) {
                steps.add(step("model", "Model", "NOT_CHECKED", "The service does not list its models"));
            } else if (models.stream().anyMatch(m -> m.equals(model) || m.equals("models/" + model))) {
                steps.add(step("model", "Model", "OK", "The model is offered to this key"));
            } else {
                // an alias is often accepted although it is not listed
                steps.add(step("model", "Model", "NOT_CHECKED", "The model is not in the list the service gave"));
            }
        }
        if (failure == null && model != null) {
            try {
                String answer = client.complete(target, "Reply with the single word OK.", "Say OK.");
                if (answer.isBlank()) {
                    failure = "The model gave an empty answer";
                    steps.add(step("answer", "A short answer", "FAILED", failure));
                } else {
                    steps.add(step("answer", "A short answer", "OK", "The model answered"));
                }
            } catch (AiCallException failed) {
                failure = failed.getMessage();
                steps.add(step("answer", "A short answer", "FAILED", failure));
            }
        } else if (failure == null) {
            steps.add(step("answer", "A short answer", "NOT_CHECKED", "Choose a model first"));
        }
        // the reason stands at the step that failed; the summary does not repeat it
        String message = failure != null ? "The connection test did not pass. The step below says why." : model == null ? "The key works. Choose a model." : "Connection test successful.";
        try {
            jdbc.update("UPDATE ai_provider SET last_test_success=?,last_test_message=?,last_test_steps=CAST(? AS jsonb),last_tested_at=now(),last_tested_by=? WHERE id=?",
                    failure == null, message.length() <= 500 ? message : message.substring(0, 500), mapper.writeValueAsString(steps), actor.getId(), id);
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("The test result could not be written");
        }
        return require(id).view();
    }

    private static IntegrationCheckService.Step step(String key, String label, String status, String detail) {
        return new IntegrationCheckService.Step(key, label, status, detail);
    }

    /** The account the assistant uses, when it is on and complete. */
    private static final java.time.Duration BALANCE_KEPT = java.time.Duration.ofMinutes(5);
    private static final int MAX_DAYS = 31;

    private record Kept(String account, java.time.Instant at, AiBalance balance) {}

    private volatile Kept kept;

    /** What is left on the account the assistant uses and what the account has used. Never throws: a failure is a status. */
    public AiBalance balance(boolean fresh) {
        try {
            var target = assistantTarget(15);
            if (target.isEmpty()) return AiBalance.without(AiBalance.NO_PROVIDER, null);
            if (!AiBalance.offeredBy(target.get().baseUrl())) return AiBalance.without(AiBalance.NOT_OFFERED, null);
            // the days need one call each, so what was read is kept for a few minutes
            String account = Integer.toHexString(String.valueOf(target.get().apiKey()).hashCode());
            Kept last = kept;
            if (!fresh && last != null && last.account().equals(account) && last.at().isAfter(java.time.Instant.now().minus(BALANCE_KEPT))) return last.balance();
            AiBalance balance = AiBalance.read(client.account(target.get(), "/alpha/billing/credits"));
            if (balance.status().equals(AiBalance.OK)) {
                balance = withAccount(target.get(), balance);
                kept = new Kept(account, java.time.Instant.now(), balance);
            }
            return balance;
        } catch (AiCallException failed) {
            return AiBalance.without(AiBalance.FAILED, failed.getMessage());
        } catch (IllegalArgumentException unreadableKey) {
            return AiBalance.without(AiBalance.FAILED, unreadableKey.getMessage());
        }
    }

    /** The account of the billing period, day by day. When it cannot be read the balance is still shown. */
    private AiBalance withAccount(AiProviderClient.Target target, AiBalance balance) {
        try {
            var summary = client.account(target, "/alpha/usage/summary");
            var end = AiBalance.periodEnd(client.account(target, "/alpha/billing/subscriptions"));
            return balance.withAccount(summary, end, days(target, summary.path("periodStart").asText("")));
        } catch (AiCallException failed) {
            return balance;
        }
    }

    /** The service gives totals since a time, so a day is the total since that day less the total since the next one. */
    private List<AiBalance.Day> days(AiProviderClient.Target target, String periodStart) throws AiCallException {
        if (periodStart.length() < 10) return List.of();
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        java.time.LocalDate first = java.time.LocalDate.parse(periodStart.substring(0, 10));
        if (first.isBefore(today.minusDays(MAX_DAYS - 1L))) first = today.minusDays(MAX_DAYS - 1L);
        List<java.time.LocalDate> dates = first.datesUntil(today.plusDays(1)).toList();
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(6)) {
            var calls = dates.stream().map(date -> pool.submit(() -> client.account(target, "/alpha/usage/summary?since=" + date + "T00:00:00Z"))).toList();
            long[] tokens = new long[dates.size() + 1];
            long[] runs = new long[dates.size() + 1];
            for (int i = 0; i < calls.size(); i++) {
                var since = calls.get(i).get();
                tokens[i] = since.path("totalTokens").asLong(0);
                runs[i] = since.path("totalCount").asLong(0);
            }
            return java.util.stream.IntStream.range(0, dates.size())
                    .mapToObj(i -> new AiBalance.Day(dates.get(i), Math.max(tokens[i] - tokens[i + 1], 0), Math.max(runs[i] - runs[i + 1], 0))).toList();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return List.of();
        } catch (java.util.concurrent.ExecutionException failed) {
            return List.of();
        }
    }

    java.util.Optional<AiProviderClient.Target> assistantTarget(int timeoutSeconds) throws AiCallException {
        List<Stored> found = select("WHERE p.is_default AND p.enabled AND p.model IS NOT NULL");
        if (found.isEmpty()) return java.util.Optional.empty();
        Stored stored = found.getFirst();
        if (stored.keyCiphertext() == null && AiProviderPreset.of(stored.view().preset()).keyRequired()) return java.util.Optional.empty();
        return java.util.Optional.of(target(stored, timeoutSeconds));
    }

    private AiProviderClient.Target target(Stored stored, int timeoutSeconds) {
        View view = stored.view();
        AiProviderPreset preset = AiProviderPreset.of(view.preset());
        String apiKey = null;
        if (stored.keyCiphertext() != null) {
            try {
                apiKey = cipher.open(view.id(), view.baseUrl(), stored.keyCiphertext());
            } catch (AiCallException unreadable) {
                throw new IllegalArgumentException(unreadable.getMessage());
            }
        }
        return new AiProviderClient.Target(preset, view.baseUrl(), apiKey, view.model(), timeoutSeconds);
    }

    private Stored require(UUID id) {
        List<Stored> found = select("WHERE p.id=?", id);
        if (found.isEmpty()) throw new IllegalArgumentException("The AI provider was not found");
        return found.getFirst();
    }

    private List<Stored> select(String tail, Object... args) {
        return jdbc.query("SELECT p.*, p.last_test_steps::text AS steps_text, u.full_name AS tester FROM ai_provider p "
                + "LEFT JOIN app_users u ON u.id=p.last_tested_by " + tail, (rs, row) -> map(rs), args);
    }

    private Stored map(ResultSet rs) throws SQLException {
        AiProviderPreset preset = AiProviderPreset.of(rs.getString("preset"));
        String baseUrl = rs.getString("base_url");
        String model = rs.getString("model");
        String subject = preset.label() + " · " + baseUrl + (model == null ? "" : " · " + model);
        IntegrationCheckService.Check lastTest = null;
        if (rs.getTimestamp("last_tested_at") != null) {
            lastTest = new IntegrationCheckService.Check("AI", rs.getBoolean("last_test_success"), rs.getString("last_test_message"), subject,
                    steps(rs.getString("steps_text")), rs.getTimestamp("last_tested_at").toInstant(), rs.getString("tester"));
        }
        View view = new View(rs.getObject("id", UUID.class), rs.getString("name"), preset.name(), preset.label(), baseUrl, model,
                rs.getString("key_ciphertext") != null, rs.getString("key_hint"),
                rs.getTimestamp("key_changed_at") == null ? null : rs.getTimestamp("key_changed_at").toInstant(),
                rs.getBoolean("enabled"), rs.getBoolean("is_default"), subject, lastTest);
        return new Stored(view, rs.getString("key_ciphertext"));
    }

    private List<IntegrationCheckService.Step> steps(String json) {
        if (json == null) return List.of();
        try {
            return mapper.readValue(json, new TypeReference<List<IntegrationCheckService.Step>>() {});
        } catch (JsonProcessingException broken) {
            return List.of();
        }
    }

    private void record(UserAccount actor, View subject, String comment, View before, View after, String oldHint, String newHint) {
        List<AuditTrailChangeResponse> changes = new ArrayList<>(AuditChanges.diff(audited(before), audited(after)));
        if (oldHint != null || newHint != null) {
            changes.add(AuditChanges.of("API credential", oldHint == null ? null : "Saved, ends " + oldHint, newHint == null ? null : "Saved, ends " + newHint));
        }
        if (changes.isEmpty()) return;
        audit.logAs(actor, ConfigurationAuditPage.INTEGRATIONS.entityType(), "AI provider: " + subject.name(), CONFIGURATION_AUDIT_ENTITY_ID,
                AUDIT_ACTION, null, null, comment, changes);
    }

    private static Map<String, Object> audited(View view) {
        if (view == null) return null;
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("Name", view.name());
        fields.put("Provider", view.presetLabel());
        fields.put("Address", view.baseUrl());
        fields.put("Model", view.model());
        fields.put("Status", view.enabled() ? "Enabled" : "Disabled");
        fields.put("Used by the assistant", view.isDefault() ? "Yes" : "No");
        return fields;
    }

    private static Input required(Input input) {
        if (input == null) throw new IllegalArgumentException("Enter the provider");
        return input;
    }

    private String name(String typed, UUID self) {
        String name = typed == null ? "" : typed.trim();
        if (name.isEmpty()) throw new IllegalArgumentException("Enter a name");
        if (name.length() > MAX_NAME) throw new IllegalArgumentException("The name is too long");
        Integer taken = jdbc.queryForObject("SELECT count(*) FROM ai_provider WHERE lower(name)=lower(?) AND id<>?", Integer.class,
                name, self == null ? new UUID(0, 0) : self);
        if (taken > 0) throw new IllegalArgumentException("Another provider already has this name");
        return name;
    }

    private static String model(String typed) {
        String model = typed == null ? "" : typed.trim();
        if (model.length() > MAX_MODEL) throw new IllegalArgumentException("The model name is too long");
        return model.isEmpty() ? null : model;
    }

    private static String key(String typed) {
        String key = typed == null ? "" : typed.trim();
        if (key.isEmpty()) return null;
        if (key.length() > MAX_KEY || !key.chars().allMatch(c -> c > 32 && c < 127)) throw new IllegalArgumentException("The API key holds a space or a character that a key cannot have");
        return key;
    }

    private static String hint(String apiKey) {
        return apiKey == null || apiKey.length() < 12 ? (apiKey == null ? null : "····") : apiKey.substring(apiKey.length() - 4);
    }
}
