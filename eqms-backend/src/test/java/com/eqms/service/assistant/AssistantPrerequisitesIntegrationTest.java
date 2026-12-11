package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.eqms.dto.navigation.NavigationItemResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.NavigationService;
import com.eqms.service.PermissionEvaluationService;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * The setup descriptions of the assistant (plan 9.4) are written by hand, so this keeps them tied to the server: each names a permission, a screen and a
 * method that exist. A renamed check or screen fails here and the description is read again.
 */
@SpringBootTest
@Transactional
class AssistantPrerequisitesIntegrationTest {

    @Autowired AssistantPrerequisites prerequisites;
    @Autowired NavigationService navigation;
    @Autowired JdbcTemplate jdbc;
    @MockBean PermissionEvaluationService permissions;
    @SpyBean com.eqms.service.SystemConfigurationService configuration;

    private static final List<String> PACKAGES = List.of("com.eqms.service.", "com.eqms.service.training.", "com.eqms.service.onlinerecord.", "com.eqms.service.report.");

    @Test
    void everyStepNamesAPermissionAMethodAndACountThatExist() {
        Set<String> codes = new HashSet<>(jdbc.queryForList("select code from permissions", String.class));
        List<String> wrong = new ArrayList<>();
        for (AssistantPrerequisites.Entry entry : AssistantPrerequisites.ENTRIES) {
            if (!codes.contains(entry.permission())) wrong.add("permission " + entry.permission());
            for (AssistantPrerequisites.Definition step : entry.steps()) {
                if (step.source() == null || step.source().isEmpty()) wrong.add("no source: " + step.text());
                else step.source().stream().filter(s -> !exists(s)).forEach(s -> wrong.add("method " + s));
                if (step.count() != null && !AssistantPrerequisites.COUNTS.containsKey(step.count())) wrong.add("count " + step.count());
            }
        }
        assertThat(wrong).isEmpty();
        AssistantPrerequisites.COUNTS.values().forEach(sql -> assertThat(jdbc.queryForObject(sql, Integer.class)).isNotNull());
    }

    @Test
    void everyScreenOfAStepIsAPageOfTheMenu() {
        // a new database has the modules switched off; every one is on here, so that a wrong page name is what makes this fail
        org.mockito.Mockito.doReturn(true).when(configuration).isFeatureEnabled(org.mockito.ArgumentMatchers.anyString());
        Set<String> pages = new HashSet<>();
        collect(navigation.getNavigation(Set.copyOf(jdbc.queryForList("select code from permissions", String.class))), pages);
        assertThat(AssistantPrerequisites.ENTRIES.stream().flatMap(e -> e.steps().stream()).map(AssistantPrerequisites.Definition::page).filter(java.util.Objects::nonNull))
                .allSatisfy(page -> assertThat(pages).contains(page));
        assertThat(AssistantPrerequisites.PLACES).allSatisfy(place -> {
            assertThat(pages).contains(place.page());
            assertThat(jdbc.queryForObject("select count(*) from permissions where code = ?", Integer.class, place.permission())).isOne();
        });
    }

    @Test
    void theMenuOfAPersonNamesTheScreensAndTheirButtons_andNothingOutsideIt() {
        org.mockito.Mockito.doReturn(true).when(configuration).isFeatureEnabled(org.mockito.ArgumentMatchers.anyString());
        UserAccount person = new UserAccount();
        person.setId(UUID.randomUUID());
        org.mockito.Mockito.when(permissions.getPermissionCodes(person)).thenReturn(Set.copyOf(jdbc.queryForList("select code from permissions", String.class)));
        org.mockito.Mockito.when(permissions.hasPermission(org.mockito.ArgumentMatchers.eq(person), org.mockito.ArgumentMatchers.anyString())).thenReturn(true);

        assertThat(prerequisites.menuOf(person))
                .anySatisfy(screen -> {
                    assertThat(screen.screen()).endsWith("All Documents");
                    assertThat(screen.buttons()).contains("New Document");
                });

        org.mockito.Mockito.when(permissions.getPermissionCodes(person)).thenReturn(Set.of());
        assertThat(prerequisites.menuOf(person)).noneSatisfy(screen -> assertThat(screen.screen()).endsWith("All Documents"));
    }

    @Test
    void aScreenIsLinkedOnlyForAPersonWhoMayOpenIt() {
        UserAccount person = new UserAccount();
        person.setId(UUID.randomUUID());
        org.mockito.Mockito.when(permissions.getPermissionCodes(person)).thenReturn(Set.of());

        Map<String, List<AssistantPrerequisites.Step>> steps = prerequisites.stepsFor(person, List.of("documents.document.create", "documents.revision.approve"));

        assertThat(steps).containsOnlyKeys("documents.document.create");
        assertThat(steps.get("documents.document.create")).isNotEmpty().allSatisfy(step -> {
            assertThat(step.path()).isNull();
            assertThat(step.screen()).isEmpty();
        });
    }

    private static void collect(List<NavigationItemResponse> items, Set<String> ids) {
        if (items == null) return;
        for (NavigationItemResponse item : items) {
            if (item.path() != null) ids.add(item.id());
            collect(item.children(), ids);
        }
    }

    private static boolean exists(String source) {
        String[] parts = source.split("#");
        for (String name : PACKAGES) {
            try {
                return Arrays.stream(Class.forName(name + parts[0]).getDeclaredMethods()).anyMatch(m -> m.getName().equals(parts[1]));
            } catch (ClassNotFoundException next) {
                // try the next package
            }
        }
        return false;
    }
}
