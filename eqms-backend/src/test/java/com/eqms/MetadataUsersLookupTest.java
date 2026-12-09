package com.eqms;

import com.eqms.auth.CurrentUserService;
import com.eqms.controller.MetadataController;
import com.eqms.entity.RoleDefinition;
import com.eqms.entity.UserAccessProfile;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccessProfileRepository;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** /metadata/users is open to every signed-in user (person pickers) but must not list other people's Access Profiles. */
@ExtendWith(MockitoExtension.class)
class MetadataUsersLookupTest {

    private static final String PROFILE_VIEW = "security.access_profiles.view";

    @Mock UserAccountRepository userAccountRepository;
    @Mock UserAccessProfileRepository userAccessProfileRepository;
    @Mock PermissionEvaluationService permissionEvaluationService;
    @Mock CurrentUserService currentUserService;

    MetadataController controller;
    UserAccount caller;
    UserAccount person;

    @BeforeEach
    void setUp() {
        controller = new MetadataController(userAccountRepository, userAccessProfileRepository, currentUserService, permissionEvaluationService);
        caller = new UserAccount();
        person = new UserAccount();
        person.setId(UUID.randomUUID());
        person.setUsername("person1");
        person.setFullName("Person One");
        lenient().when(currentUserService.requireCurrentUser()).thenReturn(caller);
        lenient().when(userAccountRepository.findAllByStatus(UserStatus.Active)).thenReturn(List.of(person));
        RoleDefinition profile = mock(RoleDefinition.class);
        lenient().when(profile.getCode()).thenReturn("QA_MANAGER");
        lenient().when(profile.getName()).thenReturn("QA Manager");
        UserAccessProfile assignment = mock(UserAccessProfile.class);
        lenient().when(assignment.getAccessProfile()).thenReturn(profile);
        lenient().when(assignment.getAccessProfileId()).thenReturn(UUID.randomUUID());
        lenient().when(userAccessProfileRepository.findByUserId(person.getId())).thenReturn(List.of(assignment));
    }

    @Test
    void omitsAccessProfilesForCallerWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, PROFILE_VIEW)).thenReturn(false);
        var body = controller.getUsersLookup(null, null).getBody();
        assertThat(body).hasSize(1);
        assertThat(body.get(0).fullName()).isEqualTo("Person One");
        assertThat(body.get(0).accessProfiles()).isEmpty();
    }

    @Test
    void includesAccessProfilesForCallerWithPermission() {
        when(permissionEvaluationService.hasPermission(caller, PROFILE_VIEW)).thenReturn(true);
        var body = controller.getUsersLookup(null, null).getBody();
        assertThat(body.get(0).accessProfiles()).extracting(MetadataController.AccessProfileLookupResponse::code).containsExactly("QA_MANAGER");
    }

    @Test
    void pagedLookupOmitsAccessProfilesForCallerWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, PROFILE_VIEW)).thenReturn(false);
        when(userAccountRepository.findMetadataLookupCandidates(org.mockito.ArgumentMatchers.eq(UserStatus.Active), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(person)));
        var body = controller.getUsersLookupPaged(1, 10, null, null, "fullName", "asc").getBody();
        assertThat(body.data()).hasSize(1);
        assertThat(body.data().get(0).accessProfiles()).isEmpty();
        org.mockito.Mockito.verifyNoMoreInteractions(userAccessProfileRepository);
    }
}
