package com.eqms;

import com.eqms.service.authorization.AuthorizationDecision;
import com.eqms.entity.AuthorizationRelationDefinition;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.AuthorizationRelationDefinitionRepository;
import com.eqms.repository.UserAccessProfileRepository;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.authorization.AuthorizationEngineService;
import com.eqms.service.authorization.AuthorizationRequest;
import com.eqms.service.authorization.ResolvedPolicy;
import com.eqms.service.authorization.ResourceAuthorizationAdapter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Characterisation of the rule for the 25 policies that involve documents.workspace.manage (step 3, Task 2). It pins what the engine decides now, so
 * that each later change (Task 3 to 6) must edit the expectation of exactly the policies the owner chose. The policy rows are a snapshot of the DEV
 * database on 2026-12-09 (src/test/resources/authz/workspace_manage_policies.csv: all policies are system policies, equal to the migration seeds).
 *
 * Groups: A = workspace.manage is the only relation next to a different required permission (a hidden second condition);
 * B = workspace.manage is one of several relations ("the DCO may act for someone else"); S = workspace.manage is the required permission itself;
 * Since V950 the "DCO may act" relation is documents.workspace.operate (a named permission, granted to every holder of workspace.manage).
 * D = the hidden second condition was dropped (V949, owner decision 2026-12-09): the specific permission alone decides.
 */
class WorkspaceManageMatrixTest {

    private static final String WS_PERMISSION = "documents.workspace.manage";
    private static final String OPERATE_PERMISSION = "documents.workspace.operate";
    private static final String WS_RELATION = "PERMISSION_DOCUMENTS_WORKSPACE_OPERATE";

    private record Row(String group, String object, String action, String state, String required, String mode, List<String> relations) {
        String key() { return group + "_" + object + "_" + action + "_" + state; }
    }

    private static List<Row> rows() throws IOException {
        try (InputStream in = WorkspaceManageMatrixTest.class.getResourceAsStream("/authz/workspace_manage_policies.csv")) {
            List<String> lines = new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().skip(1).filter(l -> !l.isBlank()).toList();
            List<Row> rows = new ArrayList<>();
            for (String line : lines) {
                String[] c = line.split(",", -1);
                rows.add(new Row(c[0], c[1], c[2], c[3], c[4], c[5], c[6].isBlank() ? List.of() : Arrays.asList(c[6].split(";"))));
            }
            return rows;
        }
    }

    private static AuthorizationDecision decide(Row row, Set<String> heldPermissions, Set<String> relationsFromAdapter) {
        PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
        when(permissions.hasPermission(org.mockito.ArgumentMatchers.any(), anyString()))
                .thenAnswer(inv -> heldPermissions.contains(inv.<String>getArgument(1)));
        AuthorizationRelationDefinitionRepository relations = mock(AuthorizationRelationDefinitionRepository.class);
        AuthorizationRelationDefinition definition = mock(AuthorizationRelationDefinition.class);
        when(definition.getResolverCode()).thenReturn("PERMISSION_RESOLVER");
        when(definition.getResolverConfig()).thenReturn(new ObjectMapper().createObjectNode().put("permissionCode", OPERATE_PERMISSION));
        when(relations.findByCodeAndResourceType(WS_RELATION, row.object())).thenReturn(Optional.of(definition));
        when(relations.findByCodeAndResourceType(org.mockito.ArgumentMatchers.argThat(code -> !WS_RELATION.equals(code)), anyString())).thenReturn(Optional.empty());

        ResolvedPolicy policy = new ResolvedPolicy(row.required().isBlank() ? null : row.required(), 1L, row.relations(), row.mode(), List.of());
        ResourceAuthorizationAdapter adapter = new ResourceAuthorizationAdapter() {
            public String resourceType() { return row.object(); }
            public String resolveState(UUID id) { return row.state(); }
            public UUID resolveDocumentTypeId(UUID id) { return null; }
            public Optional<ResolvedPolicy> resolvePolicy(String action, String state, UUID typeId) { return Optional.of(policy); }
            public Set<String> resolveMatchedRelations(UserAccount actor, UUID id) { return relationsFromAdapter; }
            public boolean isWithinObjectScope(UserAccount actor, UUID id, String action) { return true; }
        };
        AuthorizationEngineService engine = new AuthorizationEngineService(permissions, relations, mock(UserAccessProfileRepository.class), List.of(adapter));
        UserAccount actor = new UserAccount();
        actor.setId(UUID.randomUUID());
        actor.setStatus(UserStatus.Active);
        return engine.authorize(new AuthorizationRequest(actor, row.object(), UUID.randomUUID(), row.action(), null));
    }

    private static DynamicTest expect(Row row, String profile, Set<String> held, Set<String> relationsFromAdapter, boolean allowed, String reason) {
        return DynamicTest.dynamicTest(row.key() + " / " + profile, () -> {
            AuthorizationDecision decision = decide(row, held, relationsFromAdapter);
            assertThat(decision.allowed()).as(row.key() + " " + profile).isEqualTo(allowed);
            if (!allowed) assertThat(decision.reasonCode()).isEqualTo(reason);
        });
    }

    @TestFactory
    Stream<DynamicTest> groupA_theSpecificPermissionAloneIsNotEnough() throws IOException {
        return rows().stream().filter(r -> r.group().equals("A")).flatMap(r -> Stream.of(
                expect(r, "specificOnly", Set.of(r.required()), Set.of(), false, "ACTOR_NOT_ALLOWED"),
                expect(r, "operateOnly", Set.of(OPERATE_PERMISSION), Set.of(), false, "MISSING_PERMISSION"),
                expect(r, "specificAndOperate", Set.of(r.required(), OPERATE_PERMISSION), Set.of(), true, null)));
    }

    @TestFactory
    Stream<DynamicTest> groupB_dcoActsForOthersOrTheNamedRelationDoes() throws IOException {
        return rows().stream().filter(r -> r.group().equals("B")).flatMap(r -> {
            String otherRelation = r.relations().stream().filter(c -> !c.equals(WS_RELATION)).findFirst().orElseThrow();
            return Stream.of(
                    expect(r, "specificOnly", Set.of(r.required()), Set.of(), false, "ACTOR_NOT_ALLOWED"),
                    expect(r, "operateOnly", Set.of(OPERATE_PERMISSION), Set.of(), false, "MISSING_PERMISSION"),
                    expect(r, "specificAndOperate", Set.of(r.required(), OPERATE_PERMISSION), Set.of(), true, null),
                    expect(r, "specificAndNamedRelation", Set.of(r.required()), Set.of(otherRelation), true, null));
        });
    }

    @TestFactory
    Stream<DynamicTest> groupD_theSpecificPermissionAloneDecides() throws IOException {
        return rows().stream().filter(r -> r.group().equals("D")).flatMap(r -> Stream.of(
                expect(r, "specificOnly", Set.of(r.required()), Set.of(), true, null),
                expect(r, "operateOnly", Set.of(OPERATE_PERMISSION), Set.of(), false, "MISSING_PERMISSION"),
                expect(r, "holdsNothing", Set.of(), Set.of(), false, "MISSING_PERMISSION")));
    }

    @TestFactory
    Stream<DynamicTest> groupS_theSpecificPermissionAndOperateAreBothNeeded() throws IOException {
        return rows().stream().filter(r -> r.group().equals("S")).flatMap(r -> Stream.of(
                expect(r, "holdsSpecificAndOperate", Set.of(r.required(), OPERATE_PERMISSION), Set.of(), true, null),
                expect(r, "holdsSpecificOnly", Set.of(r.required()), Set.of(), false, "ACTOR_NOT_ALLOWED"),
                expect(r, "holdsOperateOnly", Set.of(OPERATE_PERMISSION), Set.of(), false, "MISSING_PERMISSION"),
                expect(r, "holdsNothing", Set.of(), Set.of(), false, "MISSING_PERMISSION")));
    }

    @TestFactory
    Stream<DynamicTest> theSnapshotCoversEveryPolicy() throws IOException {
        return Stream.of(DynamicTest.dynamicTest("A=8, B=6 (the two controlled copy preview rules need no permission since V972), D=7, S=2", () -> {
            List<Row> rows = rows();
            assertThat(rows).hasSize(23);
            assertThat(rows.stream().filter(r -> r.group().equals("A")).count()).isEqualTo(8);
            assertThat(rows.stream().filter(r -> r.group().equals("B")).count()).isEqualTo(6);
            assertThat(rows.stream().filter(r -> r.group().equals("D")).count()).isEqualTo(7);
            assertThat(rows.stream().filter(r -> r.group().equals("S")).count()).isEqualTo(2);
        }));
    }
}
