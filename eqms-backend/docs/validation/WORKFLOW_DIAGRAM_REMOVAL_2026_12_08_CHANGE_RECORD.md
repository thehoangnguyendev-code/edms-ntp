# Change record: removal of the workflow diagrams (2026-12-08)

**Request (owner):** remove the Workflow menus and function; scope confirmed as the diagram feature only, data tables dropped (DEC-WORKFLOW-DIAGRAM-REMOVAL-2026-12-08).

## Changes

| Area | Change |
|---|---|
| Screens | Workflow menu, routes, screens and translations of Document Control and Training Management removed |
| Server | `WorkflowDiagramController`, `WorkflowDiagramService`, their test and the two navigation entries removed |
| Database | V945: tables `workflow_diagrams`, `workflow_diagram_versions` and their trigger function dropped; four `*.workflow_diagram.*` permissions and their grants deleted |
| Deployment | `drawio` service removed from both compose files, nginx, the environment examples and the frontend build |
| Licence list | The draw.io container entry replaced by the draw.io plugin of the document editor, which stays |

Kept: Audit Trail records of earlier diagram changes (object type "Workflow"), Workflow Authorization, the OnlyOffice draw.io plugin.

Impact (GitNexus, upstream): `WorkflowDiagramService`, `WorkflowDiagramController`, `getNavigation` LOW.

## Evidence

- Backend suite on a fresh copy of DEV: 3490 tests, 0 failed, 64 skipped; V945 applied, no diagram table or permission left.
- Frontend: type check clean; 455 files, 2558 tests passed.
- DEV: V945 applied, backend started, `eqms-drawio` container removed.
- DEV data before the drop: 3 test diagrams (2 already deleted), 1 saved version. Copy kept outside the repository: `C:\Users\theho\eqms-dev-removed\workflow_diagrams_2026_12_08.sql`.
- Not done: screens not clicked through by hand.

## For TEST and PROD

V945 deletes diagram data with no way back. Export the two tables first if any diagram there must be kept. After the update, remove the old `drawio` container (`docker compose up -d --remove-orphans`).
