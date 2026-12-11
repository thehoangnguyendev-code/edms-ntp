package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * The question bank of plan step 7: questions as people ask them (Vietnamese and English), each with the permission a right answer rests on. Here: what
 * the AI service is told holds that action for every question, and the catalogue agrees with the server's own tables. How well a model answers the
 * questions is measured against the configured AI service, which this test does not call.
 */
@SpringBootTest
@Transactional
class AssistantQuestionBankIntegrationTest {

    @Autowired AssistantCatalog catalog;
    @Autowired JdbcTemplate jdbc;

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
        m.put("tôi muốn xem nhật ký kiểm toán", "audit.view");
        m.put("export the audit trail", "audit.export");
        m.put("tôi muốn xem ma trận đào tạo", "training.matrix.view");
        m.put("ghi kết quả bài kiểm tra", "training.assessment.record");
        m.put("tôi muốn đặt hồ sơ chữ ký mẫu", "training.signature.manage");
        m.put("make a revision obsolete", "documents.revision.obsolete");
        m.put("nâng phiên bản tài liệu", "documents.revision.upgrade");
        m.put("request an uncontrolled copy", "documents.uncontrolled_copy.request");
        return m;
    }

    @Test
    void whatTheAiServiceIsToldHoldsTheActionOfEveryQuestion() {
        List<String> told = catalog.entries().stream().map(AssistantCatalog.Entry::permissionCode).toList();
        List<String> missing = new ArrayList<>();
        bank().forEach((question, expected) -> {
            if (java.util.Arrays.stream(expected.split("[|]")).noneMatch(told::contains)) missing.add(question + "  needs " + expected);
        });
        assertThat(bank()).hasSizeGreaterThanOrEqualTo(50);
        assertThat(missing).as("questions the AI service is not given the action for").isEmpty();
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
