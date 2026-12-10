package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * The question bank of plan step 7: real questions (Vietnamese and English) against the catalogue built from the migrated schema, each with the permission the
 * answer must contain, plus a check that the catalogue agrees with the server's own tables (nothing named that does not exist, every active global policy present).
 */
@SpringBootTest
@Transactional
class AssistantQuestionBankIntegrationTest {

    @Autowired AssistantService service;
    @Autowired AssistantCatalog catalog;
    @Autowired JdbcTemplate jdbc;
    @MockBean PermissionEvaluationService permissions;

    private static Map<String, String> bank() {
        Map<String, String> m = new LinkedHashMap<>();
        // Document Control
        m.put("tôi muốn tạo tài liệu", "documents.document.create");
        m.put("làm sao để tạo tài liệu mới", "documents.document.create");
        m.put("create a document", "documents.document.create");
        m.put("tôi muốn phê duyệt tài liệu", "documents.revision.approve");
        m.put("approve a revision", "documents.revision.approve");
        m.put("ai phê duyệt được bản sửa đổi", "documents.revision.approve");
        m.put("tôi muốn rà soát tài liệu", "documents.revision.review");
        m.put("review a revision", "documents.revision.review");
        m.put("tôi muốn ban hành tài liệu", "documents.revision.publish");
        m.put("publish the revision", "documents.revision.publish");
        m.put("phát hành tài liệu", "documents.revision.publish");
        m.put("tôi muốn hủy bản sao", "documents.controlled_copy.cancel_request");
        m.put("cancel a controlled copy request", "documents.controlled_copy.cancel_request");
        m.put("tôi muốn thu hồi bản sao", "documents.controlled_copy.recall");
        m.put("recall a controlled copy", "documents.controlled_copy.recall");
        m.put("tôi muốn phân phối bản sao", "documents.controlled_copy.distribute");
        m.put("distribute copies", "documents.controlled_copy.distribute");
        m.put("tôi muốn in bản sao", "documents.controlled_copy.print");
        m.put("print a controlled copy", "documents.controlled_copy.print");
        m.put("tôi muốn tải xuống bản sao", "documents.controlled_copy.download_file");
        m.put("hủy bản nháp", "documents.revision.cancel");
        m.put("cancel a revision", "documents.revision.cancel");
        m.put("tôi muốn trình tài liệu để rà soát", "documents.revision.submit_review");
        m.put("submit a revision for review", "documents.revision.submit_review");
        m.put("tải lên file nguồn", "documents.revision.upload_source");
        m.put("upload the source file", "documents.revision.upload_source");
        // Training
        m.put("tôi muốn duyệt ma trận đào tạo", "training.matrix.approve");
        m.put("approve the training matrix", "training.matrix.approve");
        m.put("tôi muốn duyệt yêu cầu đào tạo", "training.requirement.approve");
        m.put("approve a training requirement", "training.requirement.approve");
        m.put("tôi muốn duyệt nội dung đào tạo", "training.content.approve");
        m.put("approve training content", "training.content.approve");
        m.put("tôi muốn hủy hoạt động đào tạo", "training.activity.cancel");
        m.put("cancel a training activity", "training.activity.cancel");
        // Reports
        m.put("tôi muốn duyệt mẫu báo cáo", "reports.definition.approve");
        m.put("approve a report template", "reports.definition.approve");
        m.put("tôi muốn tạo báo cáo", "reports.run.create");
        // Settings and security
        m.put("tôi muốn tạo người dùng", "settings.user.create");
        m.put("create users", "settings.user.create");
        m.put("tôi muốn sửa người dùng", "settings.user.edit|security.users.update");
        m.put("reset a user password", "settings.user.reset_password");
        m.put("gán hồ sơ truy cập", "security.access_profiles.assign");
        m.put("assign an access profile", "security.access_profiles.assign");
        return m;
    }

    private UserAccount asker() {
        UserAccount u = new UserAccount();
        u.setId(UUID.randomUUID());
        when(permissions.hasPermission(any(), anyString())).thenReturn(true);
        return u;
    }

    @Test
    void everyQuestionOfTheBankGetsTheExpectedPermissionAmongItsAnswers() {
        UserAccount asker = asker();
        List<String> wrong = new ArrayList<>();
        bank().forEach((question, expected) -> {
            List<String> codes = service.ask(asker, question).items().stream().map(AssistantService.Item::permissionCode).toList();
            if (java.util.Arrays.stream(expected.split("[|]")).noneMatch(codes::contains)) wrong.add(question + "  expected " + expected + "  got " + codes);
        });
        assertThat(wrong).as("questions answered wrongly").isEmpty();
    }

    @Test
    void theActionNamedInTheQuestionIsTheFirstAnswer() {
        UserAccount asker = asker();
        for (String q : List.of("tôi muốn ban hành tài liệu", "publish the revision", "phát hành tài liệu")) {
            assertThat(service.ask(asker, q).items().getFirst().permissionCode()).as(q).isEqualTo("documents.revision.publish");
        }
    }

    @Test
    void greetingsAndNonsenseHaveNoAnswer() {
        UserAccount asker = asker();
        for (String q : List.of("xin chào", "hello", "thời tiết hôm nay", "asdf qwer")) {
            assertThat(service.ask(asker, q).status()).as(q).isEqualTo("NO_MATCH");
        }
    }

    @Test
    void theCatalogueAgreesWithTheServerTables() {
        List<AssistantCatalog.Entry> entries = catalog.entries();
        List<String> existing = jdbc.queryForList("select code from permissions", String.class);
        assertThat(entries).filteredOn(e -> e.permissionCode() != null && !e.permissionCode().isBlank() && !"null".equals(e.permissionCode()))
                .extracting(AssistantCatalog.Entry::permissionCode).isSubsetOf(existing);
        // every active global policy with a permission is in the catalogue
        List<String> policyPermissions = jdbc.queryForList("select distinct required_permission_code from workflow_action_policies where active and document_type_id is null and required_permission_code is not null", String.class);
        assertThat(entries).extracting(AssistantCatalog.Entry::permissionCode).containsAll(policyPermissions);
        // every permission is answerable: policy entry or permission-only entry
        assertThat(entries).extracting(AssistantCatalog.Entry::permissionCode).containsAll(existing);
    }
}
