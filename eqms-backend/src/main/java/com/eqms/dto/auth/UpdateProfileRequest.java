package com.eqms.dto.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
        String fullName,
        @Size(max = 30, message = "The phone number is too long") String phone,
        // Defense-in-depth: the crop UI always exports a fixed 256x256 image (a few hundred KB of
        // base64 at most), but this endpoint has no client-side enforcement -- a direct API call
        // could otherwise submit an arbitrarily large payload. 2,000,000 chars (~1.5MB decoded) is
        // generous headroom above any legitimate cropped avatar.
        @Size(max = 2_000_000, message = "Avatar image is too large") String avatar,
        @Email(message = "Enter a valid e-mail address") @Size(max = 255) String email,
        // A new e-mail address is confirmed by the person's own username and password (owner decision DEC-SEC-2026-12-03-01): the e-mail
        // receives the password reset link and the sign-in codes, so a session left open must not be enough to take the account.
        @Size(max = 255) String username,
        @Size(max = 255) String password
) {
}
