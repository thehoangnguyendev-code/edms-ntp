package com.eqms;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The permissions table is the only wording of a permission that an Access Profile editor shows (V992): names must be told apart,
 * a description must say what ticking does, both must have Vietnamese, and a permission that nothing checks must say so.
 */
@SpringBootTest
class PermissionWordingIntegrationTest {

    /** Deleted by V993 (nothing checked them) and V995 (replaced by the permission the server already asked for). */
    private static final List<String> DELETED = List.of(
            "preferences.module.edit", "training.admin.view", "training.admin.requirement_templates.view",
            "training.admin.quiz.view", "training.admin.curriculums.view", "training.assignment.manage",
            "documents.revision.complete_training", "documents.document.update_metadata");

    @Autowired
    private JdbcTemplate jdbc;

    private List<Map<String, Object>> permissions() {
        return jdbc.queryForList("select code, name, description from permissions order by code");
    }

    @Test
    void noTwoPermissionsShareAName() {
        assertThat(jdbc.queryForList("select lower(name) from permissions group by lower(name) having count(*) > 1", String.class)).isEmpty();
    }

    @Test
    void everyDescriptionSaysSomething() {
        assertThat(permissions()).allSatisfy(p -> assertThat(String.valueOf(p.get("description"))).hasSizeGreaterThanOrEqualTo(20));
    }

    @Test
    void everyNameAndDescriptionHasVietnamese() throws IOException {
        String catalog = Files.readString(Path.of("../eqms/src/i18n/catalog.ts"));
        List<String> missing = permissions().stream()
                .flatMap(p -> Stream.of((String) p.get("name"), (String) p.get("description")))
                .filter(text -> !catalog.contains("\"" + text.replace("\\", "\\\\").replace("\"", "\\\"") + "\":"))
                .toList();
        assertThat(missing).isEmpty();
    }

    @Test
    void theOldCodesThatNothingReadsAreGone() {
        assertThat(jdbc.queryForList("select code from permissions where code like 'security.users.%' or code in "
                + "('audittrail.module.export','documents.document.manage_relations',"
                + "'documents.revision.edit_metadata','settings.user.manage')", String.class)).isEmpty();
    }

    @Test
    void theSixPermissionsThatNothingCheckedAreGoneAndNoneIsMarkedNotUsed() {
        assertThat(jdbc.queryForList("select code from permissions where code in (" + String.join(",", DELETED.stream().map(c -> "'" + c + "'").toList()) + ")", String.class)).isEmpty();
        assertThat(jdbc.queryForList("select code from permissions where name like '%(not used)'", String.class)).isEmpty();
        assertThat(jdbc.queryForList("select count(*) from sod_constraints where permission_code_a = 'training.assignment.manage' or permission_code_b = 'training.assignment.manage'", Integer.class)).containsExactly(0);
    }
}
