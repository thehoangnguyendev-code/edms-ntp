package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.user.PageResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.AdministrativeNetworkPolicyService;
import com.eqms.service.ai.AiProviderClient;
import com.eqms.service.assistant.AssistantExport;
import com.eqms.service.assistant.AssistantFiles;
import com.eqms.service.assistant.AssistantHistoryService;
import com.eqms.service.assistant.AssistantImages;
import com.eqms.service.assistant.AssistantLookups;
import com.eqms.service.assistant.AssistantService;
import com.eqms.service.assistant.AssistantSystemMap;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/** The assistant: explains what is needed to do something, for the person who asks (security.assistant.use). It never acts; it keeps the person's own conversations. */
@RestController
@RequestMapping("/assistant")
public class AssistantController {
    private static final Logger log = LoggerFactory.getLogger(AssistantController.class);

    /**
     * requestId: a name the browser gives this question, so that it can stop it. record: the address of the record on the screen. replaceFrom: the turn whose
     * question the person edited; it and the later turns give way to this question once it is answered.
     */
    public record AskRequest(String question, UUID conversationId, List<String> images, AssistantService.Screen screen, UUID requestId, String record,
                             Boolean documents, List<AssistantFiles.Upload> files, Long replaceFrom, String length) {}
    /** What is changed of a conversation; what is left out stays. */
    public record Change(String title, Boolean pinned) {}
    /** names: the words of the person's screen for the names inside the answers, so the file reads as the screen did. */
    public record ExportRequest(String format, Map<String, String> names) {}
    /** All the images and files of one question together. */
    private static final long MAX_ATTACHED = 15L * 1024 * 1024;
    public record Rating(String rating, String reason, String comment) {}
    public record Reply(UUID conversationId, long messageId, AssistantService.Answer answer) {}
    public record State(boolean available, boolean images, boolean screen, boolean records, boolean documents, boolean files, boolean lookups, String model) {}

    private final AssistantService service;
    private final AssistantHistoryService history;
    private final AssistantImages images;
    private final AssistantFiles files;
    private final CurrentUserService currentUserService;
    private final ObjectMapper mapper;
    private final AssistantLookups lookups;
    private final AdministrativeNetworkPolicyService network;
    private final AssistantSystemMap systemMap;
    private final AssistantExport export;
    /** The questions being answered now, by person and request name; true once the person has asked to stop. */
    private final Map<String, AtomicBoolean> running = new ConcurrentHashMap<>();

    /** Raised from the listener to end the call to the AI service. */
    private static final class Stopped extends RuntimeException {
        Stopped() {
            super(null, null, false, false);
        }
    }

    public AssistantController(AssistantService service, AssistantHistoryService history, AssistantImages images, AssistantFiles files, CurrentUserService currentUserService,
                               ObjectMapper mapper, AssistantLookups lookups, AdministrativeNetworkPolicyService network,
                               AssistantSystemMap systemMap, AssistantExport export) {
        this.export = export;
        this.systemMap = systemMap;
        this.service = service;
        this.history = history;
        this.images = images;
        this.files = files;
        this.currentUserService = currentUserService;
        this.mapper = mapper;
        this.lookups = lookups;
        this.network = network;
    }

    /** How the modules work and hang together, as the assistant reads it. Structure only, no record. */
    @GetMapping("/system-map")
    public Map<String, String> systemMap(@RequestParam(required = false) String module) {
        service.requireUse(currentUserService.requireCurrentUser());
        return Map.of("map", systemMap.describe(module));
    }

    @GetMapping("/state")
    public State state() {
        UserAccount user = currentUserService.requireCurrentUser();
        return new State(service.available(user), service.imageHelp(user), service.screenHelp(user), service.recordHelp(user), service.documentHelp(user), service.fileHelp(user),
                service.lookupHelp(user), service.model(user));
    }

    /**
     * Newline-delimited JSON: {"thought": "..."} while the AI service thinks (when it sends that), {"delta": "..."} while it writes, then one {"reply": {...}} with the checked answer. Written on the request
     * thread, so the person's session and permissions are the ones in force. A refusal before the first line is an ordinary error response.
     */
    @PostMapping("/ask")
    public void ask(@RequestBody AskRequest request, HttpServletRequest http, HttpServletResponse response) throws IOException {
        UserAccount user = currentUserService.requireCurrentUser();
        service.requireUse(user);
        UUID conversation = request == null ? null : request.conversationId();
        // another person's conversation is refused before anything is read, asked or counted
        if (conversation != null) history.requireOwn(user, conversation);
        String question = request == null ? null : request.question();
        List<String> pictures = request == null || request.images() == null ? List.of() : request.images();
        List<AssistantFiles.Upload> uploads = request == null || request.files() == null ? List.of() : request.files();
        AssistantFiles.checkCount(pictures.size(), uploads.size());
        long sent = pictures.stream().filter(Objects::nonNull).mapToLong(String::length).sum()
                + uploads.stream().filter(Objects::nonNull).map(AssistantFiles.Upload::data).filter(Objects::nonNull).mapToLong(String::length).sum();
        if (sent / 4 * 3 > MAX_ATTACHED) throw new IllegalArgumentException("The attachments are larger than 15 MB together");
        List<AiProviderClient.Image> attached = images.acceptAll(pictures);
        List<AssistantFiles.Read> read = files.accept(uploads);
        List<AiProviderClient.Exchange> earlier = conversation == null ? List.of() : history.recent(user, conversation, request.replaceFrom());
        AssistantService.Screen screen = request == null ? null : request.screen();
        String name = request == null || request.requestId() == null ? null : user.getId() + ":" + request.requestId();
        AtomicBoolean stop = new AtomicBoolean();
        if (name != null) running.put(name, stop);
        try {
            AssistantService.Context context = request == null ? null
                    : new AssistantService.Context(request.record(), Boolean.TRUE.equals(request.documents()), read, reading(user, http), request.length());
            // what it thinks is shown while it is being written and is not kept with the turn
            AssistantService.Answer answer = service.ask(user, question, attached, screen, context, earlier, new AiProviderClient.Listener() {
                @Override public void accept(String part) {
                    if (stop.get()) throw new Stopped();
                    write(response, Map.of("delta", part));
                }
                @Override public void thought(String part) {
                    if (stop.get()) throw new Stopped();
                    write(response, Map.of("thought", part));
                }
            });
            // a stopped question is not kept
            if (stop.get()) return;
            var recorded = history.record(user, conversation, question, answer, attached, read, screen == null ? null : screen.title(), request == null ? null : request.replaceFrom());
            write(response, Map.of("reply", new Reply(recorded.conversationId(), recorded.messageId(), answer)));
        } catch (Stopped stopped) {
            // stopped between two calls to the AI service
        } finally {
            if (name != null) running.remove(name);
        }
    }

    /**
     * The reading of data for this question, or null when it is not allowed. The application is asked over its own port with the headers that carry the
     * person's session, so the same code that guards the screens decides what is read.
     */
    private AssistantLookups.Session reading(UserAccount user, HttpServletRequest http) {
        if (!service.lookupHelp(user)) return null;
        Map<String, String> headers = new LinkedHashMap<>();
        for (String name : List.of("Cookie", "Authorization", "User-Agent", "X-Forwarded-For", "Accept-Language")) {
            String value = http.getHeader(name);
            if (value != null) headers.put(name, value);
        }
        return lookups.session("http://127.0.0.1:" + http.getLocalPort() + http.getContextPath(), headers, network.get().enabled());
    }

    /** Stops a question of the person's own that is being answered: the call to the AI service ends at its next words and nothing is kept. */
    @PostMapping("/ask/{requestId}/stop")
    public void stop(@PathVariable UUID requestId) {
        UserAccount user = currentUserService.requireCurrentUser();
        service.requireUse(user);
        AtomicBoolean stop = running.get(user.getId() + ":" + requestId);
        if (stop != null) stop.set(true);
    }

    @PutMapping("/messages/{id}/rating")
    public void rate(@PathVariable long id, @RequestBody Rating request) {
        history.rate(currentUserService.requireCurrentUser(), id, request.rating(), request.reason(), request.comment());
    }

    private void write(HttpServletResponse response, Object line) {
        try {
            if (!response.isCommitted()) {
                response.setContentType("application/x-ndjson;charset=UTF-8");
                response.setHeader("Cache-Control", "no-store");
                response.setHeader("X-Accel-Buffering", "no");
            }
            // a person who closed the page does not stop the turn: the writer swallows the failure and the answer is still kept
            PrintWriter writer = response.getWriter();
            writer.write(mapper.writeValueAsString(line));
            writer.write('\n');
            writer.flush();
            response.flushBuffer();
        } catch (IOException gone) {
            log.debug("The reader of an assistant answer is gone");
        }
    }

    @GetMapping("/conversations")
    public PageResponse<AssistantHistoryService.Conversation> conversations(@RequestParam(required = false) String search,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int limit, @RequestParam(defaultValue = "false") boolean latest) {
        return history.page(currentUserService.requireCurrentUser(), search, page, limit, latest);
    }

    @PutMapping("/conversations/{id}")
    public void change(@PathVariable UUID id, @RequestBody Change request) {
        history.update(currentUserService.requireCurrentUser(), id, request.title(), request.pinned());
    }

    /** The person's own conversation as a file: what turns() would show them now, nothing more. */
    @PostMapping("/conversations/{id}/export")
    public ResponseEntity<byte[]> export(@PathVariable UUID id, @RequestBody ExportRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        AssistantExport.File file = export.write(history.get(user, id).title(), history.turns(user, id), request.format(), request.names(), Instant.now());
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.mediaType())).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(file.fileName(), StandardCharsets.UTF_8).build().toString())
                .header("X-Content-Type-Options", "nosniff").body(file.data());
    }

    @GetMapping("/conversations/{id}")
    public List<AssistantHistoryService.Turn> turns(@PathVariable UUID id) {
        return history.turns(currentUserService.requireCurrentUser(), id);
    }

    @DeleteMapping("/conversations/{id}")
    public void delete(@PathVariable UUID id) {
        history.delete(currentUserService.requireCurrentUser(), id);
    }

    @GetMapping("/attachments/{id}")
    public ResponseEntity<byte[]> image(@PathVariable long id) {
        AiProviderClient.Image image = history.image(currentUserService.requireCurrentUser(), id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(image.mediaType()))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(image.data());
    }
}
