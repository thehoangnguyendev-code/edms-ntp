package com.eqms;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Real-DB evidence for the Self-Service menu move: V459 backfilled self_service.knowledge.view to every
 * Permission Set that already held documents.module.view, so Knowledge visibility didn't silently regress
 * when it stopped riding on the broader Documents permission.
 */
@SpringBootTest
class SelfServiceKnowledgePermissionTest {

    @Autowired private EntityManager entityManager;

    @Test
    @SuppressWarnings("unchecked")
    void v459Migration_backfilledSelfServiceKnowledgePermission_toEveryPermissionSetHoldingDocumentsModuleView() {
        List<UUID> documentsModuleViewSets = entityManager.createNativeQuery("""
                SELECT DISTINCT psi.permission_set_id
                FROM permission_set_items psi
                JOIN permissions p ON p.id = psi.permission_id
                JOIN permission_sets ps ON ps.id = psi.permission_set_id
                WHERE p.code = 'documents.module.view'
                  -- Only sets that already existed when V459 ran: the migration is a one-time backfill, so a
                  -- Permission Set created afterwards (e.g. a test fixture) is not covered by it.
                  AND ps.created_at <= (SELECT installed_on FROM flyway_schema_history WHERE version = '459')
                """).getResultList();
        assertTrue(documentsModuleViewSets.size() > 0,
                "Expected at least one Permission Set holding documents.module.view in this dev DB");

        List<UUID> selfServiceKnowledgeSets = entityManager.createNativeQuery("""
                SELECT DISTINCT psi.permission_set_id
                FROM permission_set_items psi
                JOIN permissions p ON p.id = psi.permission_id
                WHERE p.code = 'self_service.knowledge.view'
                """).getResultList();

        assertTrue(selfServiceKnowledgeSets.containsAll(documentsModuleViewSets),
                "Every Permission Set holding documents.module.view must also hold "
                        + "self_service.knowledge.view after the V459 backfill -- missing: "
                        + documentsModuleViewSets.stream().filter(id -> !selfServiceKnowledgeSets.contains(id)).toList());
    }
}
