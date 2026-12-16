package com.eqms.service;

import com.eqms.dto.notification.NotificationStreamEventResponse;
import jakarta.annotation.PreDestroy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

@Service
public class NotificationRealtimeService {

    // Zero (never time out) meant dead/zombie connections (half-open TCP, client crashed without
    // a clean close) could accumulate forever, growing the per-user emitter set indefinitely at
    // scale. Bounded to a generous 45 minutes -- long enough to rarely trigger for an active tab,
    // and the client (notificationRealtime.ts) always reconnects on a clean server-side close, so
    // this is invisible to the user, just a periodic connection refresh.
    private static final long EMITTER_TIMEOUT_MS = 45L * 60 * 1000;
    private final ConcurrentHashMap<UUID, CopyOnWriteArraySet<SseEmitter>> emittersByUser = new ConcurrentHashMap<>();

    public SseEmitter register(UUID userId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        CopyOnWriteArraySet<SseEmitter> emitters = emittersByUser.computeIfAbsent(userId, ignored -> new CopyOnWriteArraySet<>());
        emitters.add(emitter);

        Runnable cleanup = () -> removeEmitter(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            cleanup.run();
            try {
                emitter.complete();
            } catch (IllegalStateException ignored) {
                // the container already closed the stream
            }
        });
        emitter.onError(error -> cleanup.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data(new NotificationStreamEventResponse("connected", Instant.now().toString())));
        } catch (IOException | IllegalStateException ignored) {
            cleanup.run();
        }

        return emitter;
    }

    /** The users that have at least one open stream right now. */
    public Set<UUID> connectedUserIds() {
        return Set.copyOf(emittersByUser.keySet());
    }

    public void publishUserEvent(UUID userId, String eventName) {
        publishUserEvent(userId, eventName, new NotificationStreamEventResponse(eventName, Instant.now().toString()));
    }

    public void publishUserEvent(UUID userId, String eventName, Object payload) {
        if (userId == null || eventName == null || eventName.isBlank()) {
            return;
        }
        CopyOnWriteArraySet<SseEmitter> emitters = emittersByUser.get(userId);
        if (emitters == null || emitters.isEmpty()) {
            return;
        }

        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (IOException | IllegalStateException error) {
                removeEmitter(userId, emitter);
            }
        }
    }

    /** Sends an event only to the given users (every open stream of each); for signals that only some people may receive. */
    public void publishEventToUsers(java.util.Collection<UUID> userIds, String eventName, Object payload) {
        if (userIds == null || userIds.isEmpty() || eventName == null || eventName.isBlank() || payload == null) return;
        userIds.forEach(userId -> publishUserEvent(userId, eventName, payload));
    }

    /** Broadcasts a non-sensitive event with a payload (ids only, never document data) to every connected client. */
    public void publishGlobalEvent(String eventName, Object payload) {
        if (eventName == null || eventName.isBlank() || payload == null) return;
        emittersByUser.forEach((userId, emitters) -> emitters.forEach(emitter -> {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (IOException | IllegalStateException error) {
                removeEmitter(userId, emitter);
            }
        }));
    }

    /** Broadcasts a non-sensitive invalidation signal to connected clients. */
    public void publishGlobalEvent(String eventName) {
        if (eventName == null || eventName.isBlank()) return;
        NotificationStreamEventResponse payload = new NotificationStreamEventResponse(eventName, Instant.now().toString());
        emittersByUser.forEach((userId, emitters) -> emitters.forEach(emitter -> {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (IOException | IllegalStateException error) {
                removeEmitter(userId, emitter);
            }
        }));
    }

    @Scheduled(fixedRate = 25000)
    public void heartbeat() {
        NotificationStreamEventResponse payload = new NotificationStreamEventResponse("ping", Instant.now().toString());
        for (var entry : emittersByUser.entrySet()) {
            UUID userId = entry.getKey();
            Set<SseEmitter> emitters = entry.getValue();
            if (emitters == null || emitters.isEmpty()) {
                continue;
            }
            for (SseEmitter emitter : emitters) {
                try {
                    emitter.send(SseEmitter.event().name("ping").data(payload));
                } catch (IOException | IllegalStateException error) {
                    removeEmitter(userId, emitter);
                }
            }
        }
    }

    @PreDestroy
    public void shutdown() {
        emittersByUser.values().forEach(Set::clear);
        emittersByUser.clear();
    }

    private void removeEmitter(UUID userId, SseEmitter emitter) {
        CopyOnWriteArraySet<SseEmitter> emitters = emittersByUser.get(userId);
        if (emitters == null) {
            return;
        }
        emitters.remove(emitter);
        if (emitters.isEmpty()) {
            emittersByUser.remove(userId);
        }
    }
}
