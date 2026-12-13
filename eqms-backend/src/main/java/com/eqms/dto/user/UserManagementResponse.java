package com.eqms.dto.user;

import java.util.List;

public record UserManagementResponse(
        String id,
        String employeeCode,
        String fullName,
        String username,
        String email,
        String phone,
        String role,
        /** Real Access Profile names actually granting this user's entitlement (user_access_profiles),
         *  ordered by assignedAt -- NOT the legacy `role` string above. Empty means the user has zero
         *  Access Profiles and cannot use any permission-gated function until an admin assigns one. */
        List<String> accessProfileNames,
        String position,
        String businessUnit,
        String department,
        String status,
        /** True while lockedUntil is set and in the future -- i.e. handleFailedLogin() has
         * actually locked the account out of login. Separate from `status` because there is no
         * UserStatus.Locked value: a lockout can happen to an otherwise-Active account and must
         * not be confused with (or silently overwrite) Suspended/Terminated. */
        boolean accountLocked,
        boolean inSession,
        boolean online,
        String lastLogin,
        String createdDate,
        String firstName,
        String lastName,
        List<String> permissions,
        String avatar,
        boolean requirePasswordChange,
        boolean mfaEnabled,
        boolean mfaEmailFallbackEnabled,
        boolean mfaRememberDeviceEnabled,
        boolean emailNotificationsEnabled,
        boolean mfaSetupRequired,
        boolean maintenanceMode,
        String dateOfBirth,
        String gender,
        String nationality,
        String address,
        String employmentType,
        String startDate,
        String managerName,
        String language,
        String idNumber,
        String degree,
        String fieldOfStudy,
        String institution,
        String graduationYear,
        String gpa,
        List<EducationResponse> educationList,
        String professionalLevel,
        String areaOfExpertise,
        String yearsOfExperience,
        String previousEmployer,
        List<CertificationResponse> certifications,
        String passwordChangedAt,
        String suspendReason,
        String suspendedUntil,
        String terminationReason,
        String terminationDate,
        /** Admin-mandated per-user MFA requirement (see UserAccount#mfaRequiredByAdmin). */
        boolean mfaRequiredByAdmin,
        /** What the signed-in user may do with this account, for the row menu of the list. Sent with the list so the menu opens with its items already
         *  decided; null where the response is not a list row (the detail screens ask GET /users/{id}/capabilities). */
        UserActionCapabilitiesResponse capabilities,
        /** Days since the last sign-in (since the account was created when the person never signed in); null for an account that is not Active. */
        Integer inactiveDays,
        /** True when an Active account has been without a sign-in for the number of days set in Security (a flag only: nothing is suspended by it). */
        boolean inactive,
        /** Senior management person (the list of the senior management training matrix). */
        boolean seniorManagement
) {
}
