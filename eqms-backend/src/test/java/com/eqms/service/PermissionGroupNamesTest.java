package com.eqms.service;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** V1020: the group of a permission is the menu name of its screen. */
@SpringBootTest
class PermissionGroupNamesTest {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserManagementService users;

    private String group(String code) {
        return jdbc.queryForObject("select category from permissions where code = ?", String.class, code);
    }

    @Test
    void thePermissionsOfAScreenAreGroupedUnderItsMenuName() {
        assertThat(group("settings.department.view")).isEqualTo("Departments");
        assertThat(group("settings.department.manage")).isEqualTo("Departments");
        assertThat(group("settings.business_unit.view")).isEqualTo("Business Units");
        assertThat(group("training.matrix.view")).isEqualTo("Training Matrix");
        assertThat(group("training.record.export")).isEqualTo("Training Record Exports");
        assertThat(group("documents.revision.approve")).isEqualTo("Document Revisions");
    }

    @Test
    void theCatalogFiltersByTheGroupOfAModule() {
        assertThat(users.getPermissionGroups("settings")).contains("Departments", "Positions").doesNotContain("Training Matrix");
        var page = users.getPermissionCatalogPaged("settings", "Departments", null, 1, 10, "code", "asc");
        assertThat(page.data()).extracting(p -> p.code()).containsExactly("settings.department.manage", "settings.department.view");
        assertThat(users.getPermissionCatalogPaged("settings", "Departments", "view", 1, 10, "code", "asc").data()).extracting(p -> p.code()).containsExactly("settings.department.view");
    }

    @Test
    void everyPermissionHasTheNameOfAKnownScreen() {
        List<String> known = List.of(
                "Access Profiles",
                "Access Review",
                "All Records",
                "Assistant",
                "Audit Trail",
                "Backup & Restore",
                "Backup Monitoring Settings",
                "Business Units",
                "Configuration: Features",
                "Configuration: General",
                "Configuration: Image Watermark",
                "Configuration: Integrations",
                "Configuration: Notifications",
                "Configuration: Preview File",
                "Configuration: Security",
                "Controlled Copies",
                "Controlled Copies Policy",
                "Dashboard",
                "Degree Levels",
                "Departments",
                "Document Administration",
                "Document Control",
                "Document Impact Assessment",
                "Document Master",
                "Document Name Formats",
                "Document Properties",
                "Document Revisions",
                "Document Types",
                "E-Sign Config",
                "Job Assignments",
                "Knowledge Base",
                "Knowledge Categories Hierarchies",
                "Maintenance Mode",
                "My Training",
                "Notifications",
                "Notifications Administration",
                "Object Numbering",
                "Online Records",
                "Periodic Review",
                "Positions",
                "Preferences",
                "Publishing Templates",
                "Report Appearance",
                "Report Library",
                "Report Name Formats",
                "Report Properties",
                "Report Run History",
                "Report Templates",
                "Report Types",
                "Reports",
                "Retention Policies",
                "Scanned Records",
                "Scheduled Reports",
                "Schools",
                "Segregation of Duties",
                "Shared Permission Sets",
                "Specimen Signatures",
                "Storage Locations",
                "System Announcements",
                "System Information",
                "Training Activities",
                "Training Administration",
                "Training Annex",
                "Training Compliance",
                "Training Management",
                "Training Matrix",
                "Training Properties",
                "Training Record Exports",
                "Training Records",
                "Training Requirements",
                "Training Tests Library",
                "Uncontrolled Copies",
                "Uncontrolled Copies Policy",
                "User Management",
                "Workflow Authorization");
        assertThat(jdbc.queryForList("select code || ' = ' || coalesce(category, '-') from permissions where category is null or category not in (" + "?,".repeat(known.size() - 1) + "?)", String.class, known.toArray())).isEmpty();
    }
}
