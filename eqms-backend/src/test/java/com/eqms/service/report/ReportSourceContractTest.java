package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.mockito.Mockito;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AssignableTypeFilter;

import java.lang.reflect.Constructor;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * REPORT-PHASE2-2026-12-06 (owner ticked C3a): the contract every Report Type must keep, checked for every type found in the code (so a type added later is checked without anyone remembering to add it here).
 * A new source passes only when: it names what it reports, the permissions of the person and the scopes of the template are declared, every filter points at a column, a filter that lists values is a column
 * of the same code (the editor and the run dialog read its options from that column), the Sensitive and grouped fields are columns, the required fields fit in one report, no field is an identifier shown to a
 * person, and a query refuses a filter the type does not have and a scope the person has no right to.
 */
class ReportSourceContractTest {
    private static final Set<String> CATEGORIES = Set.of("Document Control", "Training Management", "Reports", "Audit Trail", "Backup & Restore", "Security & Authorization",
            "Application Settings", "System Administration", "Self-Service");
    private static final Set<String> SCOPES = Set.of("PERSONAL", "DEPARTMENT", "BUSINESS_UNIT", "SYSTEM");
    private static final Pattern IDENTIFIER_LABEL = Pattern.compile("(?i)(^|\\s)(id|uuid|guid|identifier)(\\s|$)");

    /** Every ReportMetadataProvider of the code, built with mocks for what its constructor needs. */
    static List<ReportMetadataProvider> providers() throws Exception {
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AssignableTypeFilter(ReportMetadataProvider.class));
        List<ReportMetadataProvider> found = new ArrayList<>();
        for (BeanDefinition definition : scanner.findCandidateComponents("com.eqms.service.report")) {
            if (definition.getBeanClassName().contains("Test$")) continue; // the fakes of other tests live in the same package
            Class<?> type = Class.forName(definition.getBeanClassName());
            if (type.isInterface() || java.lang.reflect.Modifier.isAbstract(type.getModifiers())) continue;
            Constructor<?> constructor = type.getDeclaredConstructors()[0];
            constructor.setAccessible(true);
            Object[] arguments;
            try {
                arguments = Stream.of(constructor.getParameterTypes()).map(ReportSourceContractTest::mock).toArray();
            } catch (RuntimeException unmockable) {
                throw new IllegalStateException(type.getName() + " takes a parameter that cannot be given by this test: " + java.util.Arrays.toString(constructor.getParameterTypes()), unmockable);
            }
            found.add((ReportMetadataProvider) constructor.newInstance(arguments));
        }
        return found;
    }

    private static Object mock(Class<?> type) {
        if (type == DocumentReportVisibility.class) return ReportTestVisibility.everything();
        Object mock = Mockito.mock(type);
        if (mock instanceof TrainingAccess access) Mockito.when(access.allDepartments(Mockito.any())).thenReturn(true);
        return mock;
    }

    private static UserAccount actor() {
        UserAccount user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setStatus(com.eqms.entity.UserStatus.Active);
        user.setDepartment("Quality Assurance");
        user.setBusinessUnit("Plant 1");
        return user;
    }

    @Test
    void everyTypeIsFoundAndCodesAreUnique() throws Exception {
        List<ReportMetadataProvider> all = providers();
        assertTrue(all.size() >= 38, "the code has at least 38 Report Types, found " + all.size());
        assertEquals(all.size(), all.stream().map(ReportMetadataProvider::code).collect(Collectors.toSet()).size(), "two types share a code");
        assertEquals(all.size(), all.stream().map(ReportMetadataProvider::name).collect(Collectors.toSet()).size(), "two types share a name");
    }

    @TestFactory
    Stream<DynamicTest> everyTypeKeepsTheContract() throws Exception {
        return providers().stream().map(p -> DynamicTest.dynamicTest(p.code(), () -> check(p)));
    }

    private static void check(ReportMetadataProvider p) {
        String who = p.code();
        assertTrue(p.code().matches("[A-Z][A-Z0-9_]{2,49}"), who + ": the code is a stable machine value");
        assertFalse(p.name().isBlank(), who + ": a name");
        assertFalse(p.description().isBlank(), who + ": says what it reports");
        assertTrue(CATEGORIES.contains(p.category()), who + ": the category is the name of a top-level menu, was " + p.category());
        assertFalse(p.allowedScopes().isEmpty(), who + ": at least one scope");
        assertTrue(SCOPES.containsAll(p.allowedScopes()), who + ": scopes are the known ones");
        assertFalse(p.columns().isEmpty(), who + ": columns");
        assertEquals(p.columns().keySet(), p.labels().keySet(), who + ": every column has a label and every label a column");
        assertTrue(p.columns().size() >= 3, who + ": a report with fewer than 3 columns is not a report");
        assertTrue(p.columns().containsKey(p.defaultSort()), who + ": the default sort is a column");
        assertFalse(p.requiredFields().isEmpty(), who + ": required fields");
        assertTrue(p.columns().keySet().containsAll(p.requiredFields()), who + ": required fields are columns");
        assertTrue(p.requiredFields().size() <= ReportMetadataProvider.MAX_REPORT_COLUMNS, who + ": the required fields fit in one report");
        assertTrue(p.columns().keySet().containsAll(p.fieldGroups().keySet()), who + ": the groups are of columns");
        assertTrue(p.columns().keySet().containsAll(p.sensitiveFields()), who + ": the Sensitive fields are columns");
        assertTrue(p.columns().keySet().containsAll(p.dateColumns()), who + ": the date columns are columns");
        assertFalse(p.identityColumn().isBlank(), who + ": a stable identity of a row");
        for (String label : p.labels().values()) {
            assertFalse(label.isBlank(), who + ": a blank label");
            assertFalse(IDENTIFIER_LABEL.matcher(label).find(), who + ": the label \"" + label + "\" names an identifier, which is never shown to a person");
        }
        Set<String> filterCodes = new HashSet<>();
        for (Map<String, String> filter : p.filters()) {
            String code = filter.get("code");
            assertTrue(filterCodes.add(code), who + ": filter " + code + " is declared twice");
            assertTrue(Set.of("TEXT", "LOOKUP", "DATE", "NUMBER").contains(filter.get("type")), who + ": filter " + code + " has a known type");
            assertFalse(filter.get("name").isBlank(), who + ": filter " + code + " has a name");
            if ("LOOKUP".equals(filter.get("type"))) {
                assertTrue(p.lookupColumns().containsKey(code), who + ": filter " + code + " says how its value is compared");
                assertTrue(p.columns().containsKey(code), who + ": the list of values of filter " + code + " is read from the column of the same code");
            }
            if ("DATE".equals(filter.get("type"))) {
                assertTrue(code.endsWith("From") || code.endsWith("To"), who + ": a date filter is a From or a To");
                String twin = code.endsWith("From") ? code.substring(0, code.length() - 4) + "To" : code.substring(0, code.length() - 2) + "From";
                assertTrue(filterCodes.contains(twin) || p.filters().stream().anyMatch(f -> twin.equals(f.get("code"))), who + ": filter " + code + " has its other end");
            }
        }
        for (String lookup : p.lookupColumns().keySet()) assertTrue(filterCodes.contains(lookup), who + ": " + lookup + " is a filter");
        for (var entry : p.filterColumns().entrySet()) {
            assertTrue(filterCodes.contains(entry.getKey()), who + ": " + entry.getKey() + " is a filter");
            assertTrue(p.columns().containsKey(entry.getValue()), who + ": filter " + entry.getKey() + " points at a column");
        }
        for (String permission : Stream.concat(p.usePermissions().stream(), p.requiredPermissions().stream()).toList()) {
            assertTrue(permission.matches("[a-z_]+(\\.[a-z_]+)+"), who + ": permission " + permission + " is a code");
        }
    }

    @TestFactory
    Stream<DynamicTest> everyTypeRefusesWhatItMustRefuse() throws Exception {
        return providers().stream().map(p -> DynamicTest.dynamicTest(p.code(), () -> {
            UserAccount actor = actor();
            // a filter the type does not have is refused, and so is a value that is not text
            assertThrows(IllegalArgumentException.class, () -> p.query(actor, List.of("SYSTEM"), Map.of("sql", "select 1")), p.code() + ": unknown filter");
            // no scope at all, and a scope that does not exist
            assertThrows(SecurityException.class, () -> p.query(actor, List.of(), Map.of()), p.code() + ": no scope");
            assertThrows(SecurityException.class, () -> p.query(actor, List.of("GLOBAL"), Map.of()), p.code() + ": unknown scope");
            // the query of a scope the template may give is built; a value never becomes SQL text
            ReportMetadataProvider.Query query = p.query(actor, List.of(p.allowedScopes().get(p.allowedScopes().size() - 1)), Map.of());
            assertNotNull(query.fromWhere());
            assertFalse(query.fromWhere().contains("Quality Assurance") || query.fromWhere().contains("Plant 1"), p.code() + ": the department and unit of the person are parameters");
            long placeholders = query.fromWhere().chars().filter(c -> c == '?').count();
            assertEquals(placeholders, query.arguments().size(), p.code() + ": one argument for each placeholder");
            String hostile = "x'; drop table app_users; --";
            for (Map<String, String> filter : p.filters()) {
                if ("DATE".equals(filter.get("type"))) continue;
                try {
                    ReportMetadataProvider.Query hostileQuery = p.query(actor, List.of(p.allowedScopes().get(p.allowedScopes().size() - 1)), Map.of(filter.get("code"), hostile));
                    assertFalse(hostileQuery.fromWhere().contains("drop table"), p.code() + ": a filter value is a parameter");
                } catch (IllegalArgumentException refused) {
                    // a filter that checks its value (a number of days, a date) refuses text: also fine, nothing reaches the SQL
                }
            }
        }));
    }

    /**
     * Writes a SELECT of every column of every type to the file named by the environment variable EQMS_REPORT_SQL_DUMP (one statement per line, "code<TAB>sql"), so the statements can be run against a copy of
     * the database. Skipped when the variable is not set.
     */
    @Test
    void dumpsTheSqlOfEveryTypeWhenAsked() throws Exception {
        String target = System.getenv("EQMS_REPORT_SQL_DUMP");
        if (target == null || target.isBlank()) return;
        List<String> lines = new ArrayList<>();
        for (ReportMetadataProvider p : providers()) {
            for (String scope : p.allowedScopes()) {
                ReportMetadataProvider.Query query = p.query(actor(), List.of(scope), Map.of());
                StringBuilder select = new StringBuilder("select ");
                int i = 0;
                for (var column : p.columns().entrySet()) select.append(i++ == 0 ? "" : ", ").append(column.getValue()).append(" as c").append(i);
                StringBuilder inlined = new StringBuilder();
                int next = 0;
                for (char c : query.fromWhere().replace('\n', ' ').toCharArray()) {
                    if (c != '?') { inlined.append(c); continue; }
                    Object value = query.arguments().get(next++);
                    inlined.append(value instanceof UUID id ? "'" + id + "'::uuid" : "'" + String.valueOf(value).replace("'", "''") + "'");
                }
                select.append(' ').append(inlined).append(" limit 3");
                lines.add(p.code() + "\t" + scope + "\t" + select);
            }
        }
        Files.write(Path.of(target), lines, StandardCharsets.UTF_8);
    }
}
