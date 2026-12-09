package com.eqms;

import com.eqms.auth.CurrentUserService;
import com.eqms.controller.PromptSpecificationController;
import com.eqms.dto.CreatePromptGenerationRunRequest;
import com.eqms.dto.CreatePromptSpecificationRequest;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.PromptSpecificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The /prompt-specs routes had no permission check at all; every signed-in user could create and list specifications. */
@ExtendWith(MockitoExtension.class)
class PromptSpecificationControllerSecurityTest {

    private static final String GATE = "settings.config_features.manage";

    @Mock PromptSpecificationService service;
    @Mock CurrentUserService currentUserService;
    @Mock PermissionEvaluationService permissionEvaluationService;

    PromptSpecificationController controller;
    UserAccount caller;

    @BeforeEach
    void setUp() {
        controller = new PromptSpecificationController(service, currentUserService, permissionEvaluationService);
        caller = new UserAccount();
        lenient().when(currentUserService.requireCurrentUser()).thenReturn(caller);
    }

    @Test
    void listRejectsUserWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, GATE)).thenReturn(false);
        assertThatThrownBy(() -> controller.list()).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
    }

    @Test
    void createRejectsUserWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, GATE)).thenReturn(false);
        assertThatThrownBy(() -> controller.create(org.mockito.Mockito.mock(CreatePromptSpecificationRequest.class)))
                .isInstanceOf(AccessDeniedException.class);
        verify(service, never()).create(any());
    }

    @Test
    void getByIdRejectsUserWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, GATE)).thenReturn(false);
        assertThatThrownBy(() -> controller.getById(UUID.randomUUID())).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
    }

    @Test
    void createRunRejectsUserWithoutPermission() {
        when(permissionEvaluationService.hasPermission(caller, GATE)).thenReturn(false);
        assertThatThrownBy(() -> controller.createRun(UUID.randomUUID(), org.mockito.Mockito.mock(CreatePromptGenerationRunRequest.class)))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(service);
    }

    @Test
    void listAllowsUserWithPermission() {
        when(permissionEvaluationService.hasPermission(caller, GATE)).thenReturn(true);
        when(service.list()).thenReturn(List.of());
        assertThat(controller.list()).isEmpty();
    }
}
