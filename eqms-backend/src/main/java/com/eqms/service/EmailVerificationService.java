package com.eqms.service;

import com.eqms.auth.TokenService;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The verification of a person's e-mail address (owner decision DEC-SEC-2026-12-03-02): a link with a button is sent to the address; opening it marks the address
 * verified. Only the hash of the secret is kept. A link works once, for 24 hours, and only while the account still has the address it was sent to.
 * The columns are read and written here (not on the account entity) so the account entity, used everywhere, is left as it is.
 */
@Service
public class EmailVerificationService {

    static final Duration VALID_FOR = Duration.ofHours(24);
    /** A new link is not sent more often than this, so the button cannot be used to flood a mailbox. */
    static final Duration RESEND_AFTER = Duration.ofSeconds(60);

    public record Status(boolean verified, String verifiedAt, String lastSentAt) {}

    private final JdbcTemplate jdbc;
    private final TokenService tokenService;
    private final NotificationDispatcher notificationDispatcher;
    private final AuditTrailService trailService;
    private final UserAccountRepository userRepository;
    private final SecureRandom random = new SecureRandom();

    public EmailVerificationService(JdbcTemplate jdbc, TokenService tokenService, NotificationDispatcher notificationDispatcher,
                                    AuditTrailService trailService, UserAccountRepository userRepository) {
        this.jdbc = jdbc;
        this.tokenService = tokenService;
        this.notificationDispatcher = notificationDispatcher;
        this.trailService = trailService;
        this.userRepository = userRepository;
    }

    public Status status(UserAccount user) {
        Timestamp verifiedAt = jdbc.query("select email_verified_at from app_users where id = ?",
                rs -> rs.next() ? rs.getTimestamp(1) : null, user.getId());
        Timestamp lastSent = jdbc.query("select max(created_at) from email_verification_tokens where user_id = ? and lower(email) = lower(?)",
                rs -> rs.next() ? rs.getTimestamp(1) : null, user.getId(), nullToEmpty(user.getEmail()));
        return new Status(verifiedAt != null,
                verifiedAt == null ? null : DateTimeFormatUtils.formatDateTime(verifiedAt.toInstant()),
                lastSent == null ? null : DateTimeFormatUtils.formatDateTime(lastSent.toInstant()));
    }

    /** The address changed: it is no longer verified, and a link is sent to the new one once the change is saved. */
    @Transactional
    public void addressChanged(UserAccount user, String newEmail) {
        jdbc.update("update app_users set email_verified_at = null where id = ?", user.getId());
        send(user, newEmail);
    }

    /** The person asks for a new link from Personal Information. */
    @Transactional
    public void resend(UserAccount user) {
        String email = user.getEmail();
        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("Your account has no e-mail address");
        }
        if (status(user).verified()) {
            throw new IllegalArgumentException("Your e-mail address is already verified");
        }
        Timestamp last = jdbc.query("select max(created_at) from email_verification_tokens where user_id = ?",
                rs -> rs.next() ? rs.getTimestamp(1) : null, user.getId());
        if (last != null && last.toInstant().plus(RESEND_AFTER).isAfter(Instant.now())) {
            throw new IllegalArgumentException("A verification e-mail was just sent. Wait a minute before asking for another one");
        }
        send(user, email);
    }

    private void send(UserAccount user, String email) {
        // an earlier link stops working: only the newest one verifies
        jdbc.update("update email_verification_tokens set used_at = now() where user_id = ? and used_at is null", user.getId());
        byte[] secret = new byte[32];
        random.nextBytes(secret);
        String rawToken = HexFormat.of().formatHex(secret);
        jdbc.update("insert into email_verification_tokens(user_id, email, token_hash, expires_at) values (?, ?, ?, ?)",
                user.getId(), email, tokenService.hashToken(rawToken), Timestamp.from(Instant.now().plus(VALID_FOR)));
        trailService.logAs(user, "USER", user.getFullName(), user.getId(), "SEND_EMAIL_VERIFICATION", null, null,
                "Verification e-mail sent", List.of(new AuditTrailChangeResponse("Email", null, email)));
        // the button opens the page of the application that confirms the link; the address is completed with the public address of the application
        Map<String, String> variables = Map.of("actionUrl", "/verify-email?token=" + rawToken, "email", email);
        afterCommit(() -> notificationDispatcher.dispatchIndependently(NotificationMandatoryEvents.EMAIL_VERIFICATION_LINK, List.of(user), variables));
    }

    /** The button of the e-mail. Works without a session: the secret of the link is the proof. Returns the address verified, shown on the page. */
    @Transactional
    public String verify(String rawToken) {
        if (rawToken == null || rawToken.isBlank() || rawToken.length() > 200) {
            throw new IllegalArgumentException("The verification link is not valid or has expired");
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                select t.id, t.user_id, t.email, t.expires_at, t.used_at, u.email as current_email
                  from email_verification_tokens t join app_users u on u.id = t.user_id
                 where t.token_hash = ? for update of t
                """, tokenService.hashToken(rawToken.trim()));
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("The verification link is not valid or has expired");
        }
        Map<String, Object> row = rows.get(0);
        boolean expired = ((Timestamp) row.get("expires_at")).toInstant().isBefore(Instant.now());
        boolean sameAddress = String.valueOf(row.get("email")).equalsIgnoreCase(nullToEmpty((String) row.get("current_email")));
        if (row.get("used_at") != null || expired || !sameAddress) {
            throw new IllegalArgumentException("The verification link is not valid or has expired");
        }
        UUID userId = (UUID) row.get("user_id");
        jdbc.update("update email_verification_tokens set used_at = now() where id = ?", row.get("id"));
        jdbc.update("update app_users set email_verified_at = now() where id = ?", userId);
        UserAccount user = userRepository.findById(userId).orElse(null);
        trailService.logAs(user, "USER", user == null ? null : user.getFullName(), userId, "VERIFY_EMAIL", "Not verified", "Verified",
                "E-mail address verified", List.of(new AuditTrailChangeResponse("Email", null, String.valueOf(row.get("email")))));
        return String.valueOf(row.get("email"));
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }
}
