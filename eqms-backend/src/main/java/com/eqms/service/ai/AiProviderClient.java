package com.eqms.service.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.helpers.MessageAccumulator;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.ImageBlockParam;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.TextBlockParam;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.function.Consumer;
import java.util.Map;
import java.util.stream.Collectors;

/** The two calls the application makes to an AI service: which models there are, and one short answer. Claude through its SDK, the rest over the OpenAI-compatible API. */
@Component
public class AiProviderClient {
    /** Room for a model that thinks before it answers; the answer itself is a number or a word. */
    static final int MAX_TOKENS = 2000;

    public record Target(AiProviderPreset preset, String baseUrl, String apiKey, String model, int timeoutSeconds) {}

    public record Image(String mediaType, byte[] data) {}

    /** An earlier question of a conversation and the answer it got. */
    public record Exchange(String question, String answer) {}

    /** What the service wrote and the tokens it says it counted; zero when it says nothing. */
    public record Completion(String text, long inputTokens, long outputTokens) {}

    /** Takes the parts of the answer, and apart from them what the service writes while it is still thinking, when it sends that. */
    public interface Listener extends Consumer<String> {
        void thought(String part);
    }

    private final ObjectMapper mapper;

    public AiProviderClient(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public List<String> models(Target target) throws AiCallException {
        AiEndpointGuard.checkBeforeCall(target.preset(), target.baseUrl());
        if (target.preset().protocol() == AiProviderPreset.Protocol.ANTHROPIC) {
            return withClaude(target, client -> client.models().list().data().stream().map(model -> model.id()).toList());
        }
        JsonNode body = send(target, request(target, "/models").GET().build());
        List<String> models = new ArrayList<>();
        body.path("data").forEach(item -> {
            String id = item.path("id").asText("");
            if (!id.isBlank()) models.add(id);
        });
        return models;
    }

    public String complete(Target target, String system, String question) throws AiCallException {
        return complete(target, system, question, null);
    }

    public String complete(Target target, String system, String question, Image image) throws AiCallException {
        return converse(target, system, List.of(), question, image == null ? List.of() : List.of(image), MAX_TOKENS, null).text();
    }

    /** A question with the turns before it. onText: when given, the service is asked to stream and every part is passed on as it comes. */
    public Completion converse(Target target, String system, List<Exchange> history, String question, List<Image> images, int maxTokens,
                               Consumer<String> onText) throws AiCallException {
        AiEndpointGuard.checkBeforeCall(target.preset(), target.baseUrl());
        if (target.preset().protocol() == AiProviderPreset.Protocol.ANTHROPIC) {
            return withClaude(target, client -> {
                var params = MessageCreateParams.builder().model(target.model()).maxTokens((long) maxTokens).system(system);
                history.forEach(turn -> params.addUserMessage(turn.question()).addAssistantMessage(turn.answer()));
                if (images.isEmpty()) {
                    params.addUserMessage(question);
                } else {
                    List<ContentBlockParam> blocks = new ArrayList<>();
                    images.forEach(image -> blocks.add(ContentBlockParam.ofImage(ImageBlockParam.builder().source(Base64ImageSource.builder()
                            .mediaType(Base64ImageSource.MediaType.of(image.mediaType())).data(Base64.getEncoder().encodeToString(image.data())).build()).build())));
                    blocks.add(ContentBlockParam.ofText(TextBlockParam.builder().text(question).build()));
                    params.addUserMessageOfContentBlockParams(blocks);
                }
                Message answer;
                if (onText == null) {
                    answer = client.messages().create(params.build());
                } else {
                    MessageAccumulator whole = MessageAccumulator.create();
                    try (var events = client.messages().createStreaming(params.build())) {
                        events.stream().peek(whole::accumulate).flatMap(event -> event.contentBlockDelta().stream()).forEach(event -> {
                            event.delta().thinking().ifPresent(thinking -> thought(onText, thinking.thinking()));
                            event.delta().text().ifPresent(text -> onText.accept(text.text()));
                        });
                    }
                    answer = whole.message();
                }
                String written = answer.stopReason().map(StopReason.REFUSAL::equals).orElse(false) ? ""
                        : answer.content().stream().flatMap(block -> block.text().stream()).map(text -> text.text()).collect(Collectors.joining()).trim();
                return new Completion(written, answer.usage().inputTokens(), answer.usage().outputTokens());
            });
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", target.model());
        Object content = question;
        if (!images.isEmpty()) {
            List<Map<String, Object>> parts = new ArrayList<>();
            parts.add(Map.of("type", "text", "text", question));
            images.forEach(image -> parts.add(Map.of("type", "image_url", "image_url",
                    Map.of("url", "data:" + image.mediaType() + ";base64," + Base64.getEncoder().encodeToString(image.data())))));
            content = parts;
        }
        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", system));
        history.forEach(turn -> {
            messages.add(Map.of("role", "user", "content", turn.question()));
            messages.add(Map.of("role", "assistant", "content", turn.answer()));
        });
        messages.add(Map.of("role", "user", "content", content));
        payload.put("messages", messages);
        // the newer OpenAI models refuse max_tokens; the other services know only that one
        boolean openAi = target.preset() == AiProviderPreset.OPENAI || target.preset() == AiProviderPreset.AZURE_OPENAI;
        payload.put(openAi ? "max_completion_tokens" : "max_tokens", maxTokens);
        if (onText != null) {
            payload.put("stream", true);
            payload.put("stream_options", Map.of("include_usage", true));
        }
        try {
            HttpRequest request = request(target, "/chat/completions").header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();
            if (onText != null) return stream(target, request, onText);
            JsonNode body = send(target, request);
            return new Completion(body.path("choices").path(0).path("message").path("content").asText("").trim(),
                    body.path("usage").path("prompt_tokens").asLong(0), body.path("usage").path("completion_tokens").asLong(0));
        } catch (JsonProcessingException impossible) {
            throw new AiCallException("The request could not be written");
        }
    }

    /** A read of the account, from the one host AiBalance names. path starts with /alpha/ and is written by this application. */
    public JsonNode account(Target target, String path) throws AiCallException {
        AiEndpointGuard.checkBeforeCall(target.preset(), target.baseUrl());
        if (!AiBalance.offeredBy(target.baseUrl()) || !path.startsWith("/alpha/")) throw new AiCallException("This service does not give its balance");
        Target account = new Target(target.preset(), "https://" + AiBalance.HOST, target.apiKey(), target.model(), target.timeoutSeconds());
        return send(account, request(account, path).GET().build());
    }

    /** Server-sent events of a chat completion. A service that does not stream answers with the whole JSON, which is read as such. */
    private Completion stream(Target target, HttpRequest request, Consumer<String> onText) throws AiCallException {
        try (HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(target.timeoutSeconds())).build()) {
            HttpResponse<java.util.stream.Stream<String>> response = http.send(request, HttpResponse.BodyHandlers.ofLines());
            int status = response.statusCode();
            try (java.util.stream.Stream<String> lines = response.body()) {
                if (status >= 300 && status < 400) throw new AiCallException("The address redirects elsewhere; enter the final address", status);
                if (status >= 400) throw new AiCallException(refusal(status, lines.collect(Collectors.joining("\n")), target.apiKey()), status);
                StringBuilder text = new StringBuilder();
                StringBuilder plain = new StringBuilder();
                long[] tokens = new long[2];
                for (var line = lines.iterator(); line.hasNext(); ) {
                    String next = line.next();
                    if (!next.startsWith("data:")) {
                        plain.append(next).append('\n');
                        continue;
                    }
                    String data = next.substring(5).strip();
                    if (data.equals("[DONE]")) break;
                    JsonNode event = mapper.readTree(data);
                    JsonNode delta = event.path("choices").path(0).path("delta");
                    // DeepSeek calls it reasoning_content, OpenRouter and Groq reasoning
                    thought(onText, delta.path("reasoning_content").asText(delta.path("reasoning").asText("")));
                    String part = delta.path("content").asText("");
                    if (!part.isEmpty()) {
                        text.append(part);
                        onText.accept(part);
                    }
                    if (event.path("usage").has("prompt_tokens")) {
                        tokens[0] = event.path("usage").path("prompt_tokens").asLong(0);
                        tokens[1] = event.path("usage").path("completion_tokens").asLong(0);
                    }
                }
                if (text.isEmpty() && !plain.toString().isBlank()) {
                    JsonNode body = mapper.readTree(plain.toString());
                    text.append(body.path("choices").path(0).path("message").path("content").asText(""));
                    if (!text.isEmpty()) onText.accept(text.toString());
                    tokens[0] = body.path("usage").path("prompt_tokens").asLong(0);
                    tokens[1] = body.path("usage").path("completion_tokens").asLong(0);
                }
                return new Completion(text.toString().trim(), tokens[0], tokens[1]);
            }
        } catch (JsonProcessingException notJson) {
            throw new AiCallException("The answer is not the expected JSON");
        } catch (IOException | java.io.UncheckedIOException unreachable) {
            throw new AiCallException("The service did not answer in time or could not be reached");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new AiCallException("The call was interrupted");
        }
    }

    private static void thought(Consumer<String> onText, String part) {
        if (onText instanceof Listener listener && !part.isEmpty()) listener.thought(part);
    }

    private interface ClaudeCall<T> {
        T apply(AnthropicClient client);
    }

    private <T> T withClaude(Target target, ClaudeCall<T> call) throws AiCallException {
        AnthropicClient client = AnthropicOkHttpClient.builder()
                .apiKey(target.apiKey())
                .baseUrl(target.baseUrl())
                .timeout(Duration.ofSeconds(target.timeoutSeconds()))
                .maxRetries(0)
                .build();
        try {
            return call.apply(client);
        } catch (AnthropicServiceException refused) {
            throw new AiCallException(refusal(refused.statusCode(), refused.getMessage(), target.apiKey()), refused.statusCode());
        } catch (AnthropicException failed) {
            throw new AiCallException("The service did not answer in time or could not be reached");
        } finally {
            client.close();
        }
    }

    private HttpRequest.Builder request(Target target, String path) throws AiCallException {
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(target.baseUrl() + path))
                    .timeout(Duration.ofSeconds(target.timeoutSeconds())).header("Accept", "application/json");
            if (target.apiKey() != null && !target.apiKey().isBlank()) {
                if (target.preset() == AiProviderPreset.AZURE_OPENAI) builder.header("api-key", target.apiKey());
                else builder.header("Authorization", "Bearer " + target.apiKey());
            }
            return builder;
        } catch (IllegalArgumentException invalid) {
            throw new AiCallException("The address or the API key holds a character that cannot be sent");
        }
    }

    private JsonNode send(Target target, HttpRequest request) throws AiCallException {
        // redirects are not followed: the key goes to the checked address only
        try (HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(target.timeoutSeconds())).build()) {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status >= 300 && status < 400) throw new AiCallException("The address redirects elsewhere; enter the final address", status);
            if (status >= 400) throw new AiCallException(refusal(status, response.body(), target.apiKey()), status);
            JsonNode body = mapper.readTree(response.body());
            if (body == null || !body.isObject()) throw new AiCallException("The answer is not the expected JSON", status);
            return body;
        } catch (JsonProcessingException notJson) {
            throw new AiCallException("The answer is not the expected JSON");
        } catch (IOException unreachable) {
            throw new AiCallException("The service did not answer in time or could not be reached");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new AiCallException("The call was interrupted");
        }
    }

    /** The status and the sentence the service gave. The text around its JSON, and the JSON itself, are not shown. */
    String refusal(int status, String text, String apiKey) {
        String reason = "";
        int start = text == null ? -1 : text.indexOf('{');
        if (start >= 0) {
            try {
                JsonNode body = mapper.readTree(text.substring(start));
                reason = body.path("error").path("message").asText(body.path("message").asText(""));
            } catch (JsonProcessingException notJson) {
                reason = "";
            }
        }
        return redact("The service answered " + status + (reason.isBlank() ? "" : ": " + reason), apiKey);
    }

    /** Some services repeat the key in their error text. */
    static String redact(String message, String apiKey) {
        String text = apiKey == null || apiKey.length() < 4 ? message : message.replace(apiKey, "***");
        text = text.replaceAll("(?i)(sk|key|gsk|xai|pplx|AIza)[-_]?[A-Za-z0-9_\\-*]{8,}", "***").replaceAll("[\\p{Cntrl}]+", " ").trim();
        return text.length() <= 300 ? text : text.substring(0, 299) + "…";
    }
}
