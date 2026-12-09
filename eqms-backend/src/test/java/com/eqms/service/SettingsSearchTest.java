package com.eqms.service;

import com.eqms.dto.navigation.NavigationItemResponse;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class SettingsSearchTest {
    private final List<NavigationItemResponse> menu = List.of(
            new NavigationItemResponse("system-administration", "System Administration", null, null, false, List.of(
                    new NavigationItemResponse("config", "Configuration", null, null, false, List.of(
                            new NavigationItemResponse("config-security", "Security", null, "/settings/configuration/security", false, null))))),
            new NavigationItemResponse("preferences", "Preferences", null, "/preferences", false, null));

    private List<String> titles(String query) {
        return SettingsSearch.search(menu, Set.of("*"), query).stream().map(SettingsSearch.Found::title).toList();
    }

    @Test
    void aSettingIsFoundInBothLanguagesAndByOtherWords() {
        assertThat(titles("session timeout").get(0)).isEqualTo("Session Timeout");
        assertThat(titles("het phien lam viec")).contains("Session Timeout");
        assertThat(titles("tự đăng xuất")).contains("Session Timeout");
    }

    @Test
    void theResultOpensThePageTheTabAndTheField() {
        SettingsSearch.Found found = SettingsSearch.search(menu, Set.of(), "Session Timeout (Minutes)").get(0);
        assertThat(found.path()).isEqualTo("/settings/configuration/security?tab=sessions-accounts&find=Session+Timeout+%28Minutes%29");
        assertThat(found.subtitle()).isEqualTo("System Administration > Configuration > Security > Sessions & Accounts");
    }

    @Test
    void nothingIsOfferedOfAPageThatIsNotInTheMenuOfThePerson() {
        assertThat(titles("maintenance")).isEmpty();
        assertThat(titles("reset mfa")).isEmpty();
        assertThat(SettingsSearch.search(List.of(), Set.of("*"), "password")).isEmpty();
    }

    @Test
    void anActionIsOfferedOnlyWithOneOfItsPermissions() {
        List<NavigationItemResponse> documents = List.of(new NavigationItemResponse("doc-all", "All Documents", null, "/documents/all", false, null));
        assertThat(SettingsSearch.search(documents, Set.of(), "tao tai lieu moi")).isEmpty();
        assertThat(SettingsSearch.search(documents, Set.of("documents.revision.upgrade"), "tao tai lieu moi")).isEmpty();
        assertThat(SettingsSearch.search(documents, Set.of("DOCUMENTS.DOCUMENT.CREATE"), "tao tai lieu moi"))
                .extracting(SettingsSearch.Found::title).contains("New Document");
        assertThat(SettingsSearch.search(documents, Set.of("*"), "tao tai lieu moi")).isNotEmpty();
    }

    @Test
    void theNameOfAPageAloneDoesNotListEverythingInIt() {
        assertThat(titles("administration")).isEmpty();
        assertThat(titles("   ")).isEmpty();
    }
}
