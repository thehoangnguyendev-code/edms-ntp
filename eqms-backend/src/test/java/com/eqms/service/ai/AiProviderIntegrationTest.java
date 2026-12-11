package com.eqms.service.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** The whole path of an AI provider account against a throwaway database and a stand-in AI service on this machine. */
@SpringBootTest
@Transactional
class AiProviderIntegrationTest {
    private static final String KEY = "sk-live-0123456789abcdef";

    @Autowired AiProviderService providers;
    @Autowired AiAssistantService assistant;
    @Autowired UserAccountRepository users;
    @Autowired JdbcTemplate jdbc;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager entities;

    private HttpServer server;
    private String url;
    private final List<String> calls = new ArrayList<>();
    private String reply = "2";
    private String stream;
    private int modelsStatus = 200;
    private UserAccount actor;

    @BeforeEach
    void start() throws IOException {
        actor = users.findAll().getFirst();
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            calls.add(exchange.getRequestURI().getPath() + " " + exchange.getRequestHeaders().getFirst("Authorization") + " " + body);
            boolean models = exchange.getRequestURI().getPath().endsWith("/models");
            byte[] answer = (models ? "{\"data\":[{\"id\":\"m1\"}]}" : "{\"usage\":{\"prompt_tokens\":1000,\"completion_tokens\":50},\"choices\":[{\"message\":{\"content\":\"" + reply + "\"}}]}")
                    .getBytes(StandardCharsets.UTF_8);
            if (!models && stream != null) answer = stream.getBytes(StandardCharsets.UTF_8);
            if (models && modelsStatus != 200) exchange.getResponseHeaders().add("Location", "http://127.0.0.1:1/elsewhere");
            exchange.sendResponseHeaders(models ? modelsStatus : 200, answer.length);
            exchange.getResponseBody().write(answer);
            exchange.close();
        });
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private AiProviderService.View add(String name) {
        return providers.create(actor, new AiProviderService.Input(name, "SELF_HOSTED", url, "m1", KEY, true));
    }

    private AiAssistantService.Reply ask(String question, AiProviderClient.Image image) {
        return assistant.converse(actor, "THE SYSTEM", List.of(new AiProviderClient.Exchange("earlier question", "earlier answer")), question, image == null ? List.of() : List.of(image), null);
    }

    @Test
    void anImageGoesToTheServiceOnlyWhenImagesAreAllowed() {
        add("Local model");
        var picture = new AiProviderClient.Image("image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G'});

        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, false, false));
        assertThat(ask("what is this", picture).outcome()).isEqualTo(AiAssistantService.Outcome.NOT_CONFIGURED);
        assertThat(calls).isEmpty();

        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, true, false));

        assertThat(ask("what is this", picture).outcome()).isEqualTo(AiAssistantService.Outcome.ANSWERED);
        assertThat(calls).anyMatch(c -> c.contains("\"image_url\"") && c.contains("data:image/png;base64,iVBORw=="));
    }

    private String audited() {
        entities.flush(); // the audit records are JPA entities, the queries below plain SQL
        return String.join("\n", jdbc.queryForList(
                "select coalesce(entity_name,'') || ' ' || row_to_json(a)::text from audit_logs a where entity_type='SYSTEM_CONFIGURATION_INTEGRATIONS'", String.class))
                + String.join("\n", jdbc.queryForList("select row_to_json(c)::text from audit_log_changes c", String.class));
    }

    @Test
    void theKeyIsStoredSealed_shownOnlyByItsLastFourCharacters_andNeverAudited() {
        AiProviderService.View view = add("Local model");

        assertThat(view.hasKey()).isTrue();
        assertThat(view.keyHint()).isEqualTo("cdef");
        assertThat(view.isDefault()).isTrue();
        assertThat(view.toString()).doesNotContain(KEY);
        assertThat(jdbc.queryForObject("select key_ciphertext from ai_provider where id=?", String.class, view.id())).doesNotContain("0123456789");
        assertThat(audited()).contains("Local model").doesNotContain("0123456789");
    }

    @Test
    void movingTheAccountToAnotherAddress_asksForTheKeyAgain() {
        UUID id = add("Local model").id();

        assertThatThrownBy(() -> providers.update(actor, id, new AiProviderService.Input("Local model", "OPENAI", null, "m1", null, true)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(providers.update(actor, id, new AiProviderService.Input("Renamed", "SELF_HOSTED", url, "m1", null, true)).keyHint()).isEqualTo("cdef");
    }

    @Test
    void theConnectionTest_sendsTheKey_andKeepsWhatItFound() {
        UUID id = add("Local model").id();

        AiProviderService.View tested = providers.test(actor, id);

        assertThat(tested.lastTest().success()).isTrue();
        assertThat(tested.lastTest().steps()).extracting(s -> s.key() + "=" + s.status()).containsExactly("reach=OK", "model=OK", "answer=OK");
        assertThat(calls).allMatch(c -> c.contains("Bearer " + KEY));
    }

    @Test
    void aRedirectIsNotFollowed() {
        UUID id = add("Local model").id();
        modelsStatus = 302;

        AiProviderService.View tested = providers.test(actor, id);

        assertThat(tested.lastTest().success()).isFalse();
        assertThat(tested.lastTest().steps()).anySatisfy(step -> assertThat(step.detail()).contains("redirects"));
        assertThat(calls).hasSize(1);
    }

    @Test
    void theAssistantIsReadyOnlyWhenTurnedOnWithAProvider_sendsTheConversation_andStopsAtTheDailyLimit() {
        assistant.save(actor, new AiAssistantService.Settings(true, 1, 15, false, false));
        assertThat(assistant.ready()).isFalse();
        add("Local model");
        assertThat(assistant.ready()).isTrue();

        reply = "ACTIONS: -";
        assertThat(ask("xem lại tài liệu", null)).isEqualTo(new AiAssistantService.Reply(AiAssistantService.Outcome.ANSWERED, "ACTIONS: -"));
        assertThat(ask("nữa", null).outcome()).isEqualTo(AiAssistantService.Outcome.LIMIT_REACHED);
        assertThat(calls).hasSize(1);
        assertThat(calls.getFirst()).containsSubsequence("THE SYSTEM", "earlier question", "earlier answer", "xem lại tài liệu");
        assertThat(calls.getFirst()).contains("\"assistant\"");

        assistant.save(actor, new AiAssistantService.Settings(false, 20, 15, false, false));
        assertThat(assistant.ready()).isFalse();
        assertThat(ask("nữa", null).outcome()).isEqualTo(AiAssistantService.Outcome.NOT_CONFIGURED);
    }

    @Test
    void theTokensTheServiceReports_areAddedUp_alsoForAnEmptyAnswer() {
        jdbc.update("delete from ai_assistant_token_usage");
        add("Local model");
        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, false, false));

        ask("một", null);
        reply = "";
        ask("hai", null);

        var expected = new AiAssistantService.Totals(2, 2000, 100);
        assertThat(assistant.usage().today()).isEqualTo(expected);
        assertThat(assistant.usage().allTime()).isEqualTo(expected);
        assertThat(assistant.usage().daily()).extracting(AiAssistantService.Day::tokens).containsExactly(2100L);
        assertThat(providers.balance(false).status()).isEqualTo(AiBalance.NOT_OFFERED);
    }

    @Test
    void aStreamedAnswerIsPassedOnPartByPart_andItsTokensCounted() {
        jdbc.update("delete from ai_assistant_token_usage");
        add("Local model");
        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, false, false));
        stream = "data: {\"choices\":[{\"delta\":{\"content\":\"Xin \"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"chào\"}}]}\n\n"
                + "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":7,\"completion_tokens\":3}}\n\ndata: [DONE]\n\n";
        List<String> parts = new ArrayList<>();

        var reply = assistant.converse(actor, "THE SYSTEM", List.of(), "chào", List.of(), parts::add);

        assertThat(parts).containsExactly("Xin ", "chào");
        assertThat(reply.text()).isEqualTo("Xin chào");
        assertThat(assistant.usage().today()).isEqualTo(new AiAssistantService.Totals(1, 7, 3));
        assertThat(calls.getFirst()).contains("\"stream\":true", "include_usage");
    }

    @Test
    void whatTheServiceThinksIsPassedOnApartFromItsAnswer() {
        add("Local model");
        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, false, false));
        stream = "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"Nghĩ \",\"content\":null}}]}\n\ndata: {\"choices\":[{\"delta\":{\"reasoning\":\"tiếp\"}}]}\n\n"
                + "data: {\"choices\":[{\"delta\":{\"content\":\"Xong\",\"reasoning_content\":null}}]}\n\ndata: [DONE]\n\n";
        List<String> words = new ArrayList<>();
        List<String> thoughts = new ArrayList<>();

        var reply = assistant.converse(actor, "THE SYSTEM", List.of(), "chào", List.of(), new AiProviderClient.Listener() {
            @Override public void accept(String part) { words.add(part); }
            @Override public void thought(String part) { thoughts.add(part); }
        });

        assertThat(thoughts).containsExactly("Nghĩ ", "tiếp");
        assertThat(words).containsExactly("Xong");
        assertThat(reply.text()).isEqualTo("Xong");
    }

    @Test
    void anEmptyAnswerOfTheService_isAFailure() {
        add("Local model");
        assistant.save(actor, new AiAssistantService.Settings(true, 20, 15, false, false));
        reply = "";

        assertThat(ask("viết cho tôi bài thơ", null).outcome()).isEqualTo(AiAssistantService.Outcome.FAILED);
    }
}
