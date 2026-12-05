import { useEffect, useState } from "react";
import { MoreVertical } from "lucide-react";
import { IconTrash, IconUserEdit, IconUserPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button/Button";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { FormModal } from "@/components/ui/modal/FormModal";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import type { TrainingPerson } from "@/api/trainingActivities";
import { ProposedParticipantsPicker } from "@/components/training/ProposedParticipantsPicker";
import { TrainingPersonName } from "@/components/training/TrainingPersonName";
import { tr } from "@/i18n";

/** A person chosen on a form, as the list shows them. */
export interface ProposedPerson {
  personId: string;
  fullName: string;
  username?: string | null;
  email?: string | null;
  employeeCode?: string | null;
  department?: string | null;
  position?: string | null;
  avatar?: string | null;
}
type Person = ProposedPerson;
const asProposed = (p: TrainingPerson): ProposedPerson => ({
  personId: p.id,
  fullName: p.fullName,
  username: p.username,
  email: p.email,
  employeeCode: p.employeeCode,
  department: p.department,
  position: p.position,
  avatar: p.avatar,
});
const asPerson = (p: ProposedPerson): TrainingPerson => ({
  id: p.personId,
  fullName: p.fullName,
  username: p.username,
  email: p.email,
  employeeCode: p.employeeCode,
  department: p.department,
  position: p.position,
  avatar: p.avatar,
});

/** The words of the list: what the people are chosen for. */
export interface ProposedParticipantsLabels {
  title: string;
  description: string;
  localNotice: string;
  emptyTitle: string;
  emptyDescription: string;
  modalTitle: string;
}

/**
 * A list of people chosen on a form and kept by the form (`pending`, `onPendingChange`), for example the people who were trained on paper in a Legacy Import. It saves nothing by itself: the
 * form sends the people when it is saved. The people of a training are not chosen here: the training matrix says who must be trained, and the organizer adds them on the training activity.
 */
export function ProposedParticipantsField({
  pending,
  onPendingChange,
  labels,
}: {
  pending: ProposedPerson[];
  onPendingChange: (people: ProposedPerson[]) => void;
  labels: ProposedParticipantsLabels;
}) {
  const [adding, setAdding] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [selectionPeople, setSelectionPeople] = useState<TrainingPerson[]>([]);
  const [openNo, setOpenNo] = useState(0);
  const menu = usePortalDropdown();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const save = (ids: string[], chosen: TrainingPerson[] = []) => {
    const byId = new Map([
      ...pending.map((p) => [p.personId, p] as const),
      ...chosen.map((p) => [p.id, asProposed(p)] as const),
    ]);
    onPendingChange(ids.map((id) => byId.get(id)).filter((p): p is ProposedPerson => !!p));
    setAdding(false);
  };

  const people = pending;
  const totalItems = people.length;
  // "Add" while nobody is on the list, "Edit" once there is somebody
  const hasPeople = totalItems > 0;
  const allPersonIds = people.map((p) => p.personId);
  const totalPages = Math.max(1, Math.ceil(people.length / limit));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const shown = people.slice((page - 1) * limit, page * limit);
  const columns: DataTableColumn<Person>[] = [
    {
      id: "rowNo",
      header: "No.",
      locked: true,
      cell: (_p, i) => (page - 1) * limit + i + 1,
    },
    {
      id: "code",
      header: tr("Employee ID"),
      cell: (p) => (
        <span className="font-semibold text-emerald-600">
          {p.employeeCode ?? "—"}
        </span>
      ),
    },
    {
      id: "name",
      header: "Full Name",
      cell: (p) => (
        <TrainingPersonName fullName={p.fullName} avatar={p.avatar} />
      ),
    },
    { id: "username", header: "Username", cell: (p) => p.username ?? "—" },
    { id: "email", header: "Email", cell: (p) => p.email ?? "—" },
    {
      id: "department",
      header: "Department",
      cell: (p) => p.department ?? "—",
    },
    { id: "position", header: "Position", cell: (p) => p.position ?? "—" },
  ];
  const action = {
    cell: (p: Person) => (
      <button
        type="button"
        ref={menu.getRef(p.personId)}
        aria-label={tr("More actions")}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 md:h-8 md:w-8"
        onClick={(event) => menu.toggle(p.personId, event)}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
    ),
  };
  const actionRow = people.find((p) => p.personId === menu.openId);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">
            {labels.title}
            {totalItems ? ` (${totalItems})` : ""}
          </h3>
          <p className="text-xs text-slate-500">{labels.description}</p>
        </div>
        <Button
          size="sm"
          variant="default"
          onClick={() => {
            setSelection(allPersonIds);
            setSelectionPeople(people.map(asPerson));
            setOpenNo((n) => n + 1);
            setAdding(true);
          }}
        >
          {hasPeople ? <IconUserEdit className="mr-1.5 h-4 w-4" /> : <IconUserPlus className="mr-1.5 h-4 w-4" />}
          {hasPeople ? tr("Edit Participants") : tr("Add Participants")}
        </Button>
      </div>
      <WarningBanner variant="info" description={labels.localNotice} />
      <DataTable
        rows={shown}
        getRowKey={(p) => p.personId}
        columns={columns}
        action={action}
        pagination={
          totalItems > 0 ? (
            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              itemsPerPage={limit}
              onPageChange={setPage}
              onItemsPerPageChange={(value) => {
                setLimit(value);
                setPage(1);
              }}
            />
          ) : undefined
        }
        emptyState={<TableEmptyState title={labels.emptyTitle} description={labels.emptyDescription} />}
      />
      <PortalDropdownMenu
        isOpen={!!actionRow}
        onClose={menu.close}
        position={menu.position}
        minWidth={200}
      >
        {actionRow && (
          <div className="py-1">
            <DropdownMenuItem
              icon={<IconTrash className="h-4 w-4" />}
              onClick={() => {
                menu.close();
                save(allPersonIds.filter((id) => id !== actionRow.personId));
              }}
            >
              {tr("Remove")}
            </DropdownMenuItem>
          </div>
        )}
      </PortalDropdownMenu>
      <FormModal
        isOpen={adding}
        onClose={() => setAdding(false)}
        title={labels.modalTitle}
        confirmText={`${tr("Save")} (${selection.length})`}
        size="2xl"
        className="max-w-5xl"
        confirmDisabled={
          selection.length === allPersonIds.length &&
          selection.every((id) => allPersonIds.includes(id))
        }
        onConfirm={() => save(selection, selectionPeople)}
      >
        <ProposedParticipantsPicker
          key={openNo}
          initialIds={allPersonIds}
          initialPeople={people.map(asPerson)}
          onChange={(ids, chosen) => {
            setSelection(ids);
            setSelectionPeople(chosen);
          }}
        />
      </FormModal>
    </div>
  );
}
