package com.eqms.service;

import java.util.Set;

/**
 * The account e-mails that carry a secret or that the person cannot do without: the code to sign in, the link to set a new password, the temporary password of an
 * unlocked account, and the notice that the administrator no longer requires multi-factor authentication (owner decision 2026-11-17, Decision Log
 * NOTIFICATION-ACCOUNT-EMAILS-2026-11-17).
 *
 * <p>They are registry events like the others, so an administrator edits their wording and who gets them, but they are:
 * <ul>
 *   <li><b>e-mail only</b> - the secret must never be kept as an in-app notification (it would sit in the database and show in the bell);</li>
 *   <li><b>always sent</b> - the event cannot be switched off, its e-mail cannot be turned off, and it is never held back by a digest or by quiet hours (a code that
 *       arrives the next morning is of no use, and a held message would be kept unencrypted in the dispatch queue).</li>
 * </ul>
 */
public final class NotificationMandatoryEvents {

    public static final String MFA_LOGIN_CODE = "security.mfa_login_code";
    public static final String PASSWORD_RESET_LINK = "security.password_reset_link";
    public static final String ACCOUNT_UNLOCKED = "security.account_unlocked";
    public static final String ACCOUNT_PASSWORD_RESET = "security.account_password_reset";
    public static final String MFA_REQUIREMENT_REMOVED = "security.mfa_requirement_removed";
    /** An administrator removed the authenticator of the person (lost device); they enrol again at the next sign-in. A security notice the person must always get. */
    public static final String ACCOUNT_MFA_RESET = "security.account_mfa_reset";
    /** The link (a button) that verifies a person's e-mail address (DEC-SEC-2026-12-03-02). It carries a secret. */
    public static final String EMAIL_VERIFICATION_LINK = "security.email_verification_link";
    /**
     * The sign-in details of an account an administrator created (owner request 2026-12-03): user name, e-mail, password, the address to sign in. Two wordings so
     * each is translated whole: with the step "change it at the first sign-in" when Security requires it, and without.
     */
    public static final String ACCOUNT_CREATED_TEMPORARY_PASSWORD = "security.account_created_temporary_password";
    public static final String ACCOUNT_CREATED = "security.account_created";

    private static final Set<String> CODES = Set.of(MFA_LOGIN_CODE, PASSWORD_RESET_LINK, ACCOUNT_UNLOCKED, ACCOUNT_PASSWORD_RESET, MFA_REQUIREMENT_REMOVED, ACCOUNT_MFA_RESET, EMAIL_VERIFICATION_LINK,
            ACCOUNT_CREATED_TEMPORARY_PASSWORD, ACCOUNT_CREATED);

    private NotificationMandatoryEvents() {
    }

    public static boolean isMandatory(String eventCode) {
        return eventCode != null && CODES.contains(eventCode);
    }

    public static Set<String> all() {
        return CODES;
    }
}
