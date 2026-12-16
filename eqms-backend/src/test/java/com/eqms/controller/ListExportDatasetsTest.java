package com.eqms.controller;

import com.eqms.controller.training.*;
import com.eqms.service.export.TableExcelWriter;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ListExportDatasetsTest {
    private final ExecutedRecordController executed = mock(ExecutedRecordController.class);
    private final SodConstraintController sod = mock(SodConstraintController.class);
    private final ObjectMapper json = new ObjectMapper();
    private final ListExportDatasets lists = new ListExportDatasets(json, mock(UncontrolledCopyController.class), executed,
            mock(OnlineRecordController.class), mock(TrainingActivityController.class), mock(TrainingComplianceController.class),
            mock(TrainingFollowUpController.class), mock(SettingsUserController.class), sod, mock(AccessReviewController.class),
            mock(TrainingPersonnelReviewController.class), mock(TrainingAssessmentLibraryController.class),
            mock(TrainingJobAssignmentController.class), mock(DocumentTypeAdminController.class), mock(SettingsDictionaryController.class));

    private String csv(String dataset, Map<String, String> query) throws Exception {
        var out = new ByteArrayOutputStream();
        try (var writer = new TableExcelWriter(TableExcelWriter.Format.CSV, null)) {
            lists.write(lists.find(dataset), query, writer);
            writer.write(out);
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private void answer(int page, List<Map<String, Object>> rows) {
        when(executed.list(eq(page), anyInt(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn((ResponseEntity) ResponseEntity.ok(Map.of("data", rows)));
    }

    @Test
    void readsEveryPageWithTheFiltersOfTheScreen() throws Exception {
        answer(1, List.of(Map.of("recordNumber", "R-1", "filledAt", "2026-03-05T01:02:03Z")));
        answer(2, List.of(Map.of("recordNumber", "R-2")));
        answer(3, List.of());

        String file = csv("executed-records", Map.of("search", "batch", "sortBy", "recordNumber", "sortDirection", "asc"));

        assertThat(file).contains("R-1", "R-2", "05/03/2026 08:02");
        verify(executed).list(1, ListExportDatasets.PAGE_SIZE, "batch", null, null, null, null, null, null, "recordNumber", "asc");
    }

    @Test
    void stopsWhenAListIgnoresThePageNumber() throws Exception {
        answer(1, List.of(Map.of("recordNumber", "R-1")));
        answer(2, List.of(Map.of("recordNumber", "R-1")));

        assertThat(csv("executed-records", Map.of()).lines().filter(line -> line.contains("R-1")).count()).isEqualTo(1);
    }

    @Test
    void writesTheNamesOfAListAndTheServersLabel() throws Exception {
        assertThat(ListExportDatasets.value(json.readTree("{\"a\":[{\"fullName\":\"An\"},{\"fullName\":\"Binh\"}]}"), "a")).isEqualTo("An; Binh");
        assertThat(ListExportDatasets.value(json.readTree("{\"status\":\"OPEN\",\"statusLabel\":\"Open\"}"), "status")).isEqualTo("Open");
        assertThat(ListExportDatasets.value(json.readTree("{\"name\":\"SOP\"}"), "name")).isEqualTo("SOP");
    }

    @Test
    void writesNumbersAndCodesAsTheScreenDoes() throws Exception {
        var row = json.createObjectNode();
        row.put("percent", new java.math.BigDecimal("3E+1"));
        row.put("permissionCount", -1);
        row.put("methods", "CLASSROOM,SELF_READING");

        assertThat(String.valueOf(ListExportDatasets.value(row, "percent"))).isEqualTo("30");
        assertThat(ListExportDatasets.value(row, "permissionCount")).isEqualTo("All");
        assertThat(ListExportDatasets.value(row, "methods").toString()).doesNotContain("_").contains(", ");
    }

    @Test
    void askingForTheColumnsReadsNothing() throws Exception {
        for (var dataset : lists.all()) {
            List<String> headers = new ArrayList<>();
            try (var writer = new TableExcelWriter(TableExcelWriter.Format.XLSX, null, headers::addAll)) {
                lists.write(dataset, Map.of(), writer);
            } catch (TableExcelWriter.HeadersCaptured expected) {
                // the export stops at the headings
            }
            assertThat(headers).as(dataset.fileName()).isNotEmpty().doesNotHaveDuplicates();
        }
        assertThat(lists.all()).hasSize(19);
        verifyNoInteractions(executed, sod);
    }

    /** A misspelt field would leave a column empty without any error. */
    @Test
    void everyFieldOfATypedListExistsInItsRow() {
        Map<String, Class<?>> rows = Map.of(
                "uncontrolled-copies", com.eqms.dto.uncontrolledcopy.UncontrolledCopyResponse.class,
                "executed-records", com.eqms.dto.executedrecord.ExecutedRecordResponse.class,
                "time-limited-users", com.eqms.dto.user.TimeLimitedUserGrantResponse.class,
                "logged-in-users", com.eqms.dto.user.LoggedInSessionResponse.class,
                "sod-violations", com.eqms.dto.user.SodViolationResponse.class,
                "document-types", com.eqms.dto.dictionary.DocumentTypeDictionaryResponse.class,
                "document-sub-types", com.eqms.dto.dictionary.DocumentSubTypeDictionaryResponse.class,
                "departments", com.eqms.dto.dictionary.DepartmentDictionaryResponse.class,
                "positions", com.eqms.dto.dictionary.PositionDictionaryResponse.class,
                "business-units", com.eqms.dto.dictionary.BusinessUnitDictionaryResponse.class);
        rows.forEach((dataset, type) -> {
            var fields = Arrays.stream(type.getRecordComponents()).map(java.lang.reflect.RecordComponent::getName).toList();
            assertThat(fields).as(dataset).containsAll(lists.find(dataset).columns().stream().map(ListExportDatasets.Column::field).toList());
        });
    }
}
