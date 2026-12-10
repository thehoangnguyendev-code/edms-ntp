package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Appendix A (who does what, when: every active workflow policy) and Appendix B (every permission and the standard Access Profiles that give it) of the
 * authorization plan, line by line against the database the migrations build. A change of a rule or a permission fails here until the appendix is
 * rewritten on purpose: ./mvnw test -Dtest=AuthorizationAppendixBaselineTest -Dauthz.baseline.update=true, then review the diff of the .txt files.
 */
@SpringBootTest
class AuthorizationAppendixBaselineTest {
    private static final Path DIR = Path.of("src/test/resources/authz-baseline");

    @Autowired JdbcTemplate jdbc;

    /**
     * Open, waiting for the owner/QA: on a database built from the migrations the rule REVISION / COMPLETE_TRAINING asks for this permission and no
     * standard profile gives it (on DEV and in WorkflowActionDefaultPolicyRegistry the rule asks for no permission, only one of three actor rights).
     */
    private static final List<String> OPEN = List.of("documents.revision.complete_training");

    @Test
    void appendixA_everyPolicyIsAsWritten() throws Exception {
        compare("phu-luc-a");
    }

    @Test
    void appendixB_everyPermissionIsInTheProfilesWritten() throws Exception {
        compare("phu-luc-b");
    }

    @Test
    void noRuleNeedsAPermissionThatDoesNotExistOrThatNoStandardProfileGives() throws Exception {
        List<String> given = lines("phu-luc-b").stream().filter(l -> !l.endsWith("| -")).map(l -> l.substring(0, l.indexOf(" |"))).toList();
        List<String> needed = jdbc.queryForList(
                "select distinct required_permission_code from workflow_action_policies where active and coalesce(required_permission_code, '') <> ''", String.class);
        assertThat(needed.stream().filter(code -> !OPEN.contains(code)).toList()).allSatisfy(code -> assertThat(given).contains(code));
    }

    private List<String> lines(String name) throws Exception {
        return jdbc.queryForList(Files.readString(DIR.resolve(name + ".sql"), StandardCharsets.UTF_8), String.class);
    }

    private void compare(String name) throws Exception {
        List<String> actual = lines(name);
        Path baseline = DIR.resolve(name + ".txt");
        if (Boolean.getBoolean("authz.baseline.update")) Files.write(baseline, actual, StandardCharsets.UTF_8);
        assertThat(actual).containsExactlyElementsOf(Files.readAllLines(baseline, StandardCharsets.UTF_8));
    }
}
