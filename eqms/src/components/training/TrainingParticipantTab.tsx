import { useEffect, useRef, useState } from "react";
import { Check, Search, Trash2, User } from "lucide-react";
import type { TrainingPerson } from "@/api/trainingActivities";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { FormModal } from "@/components/ui/modal/FormModal";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { TABLE_STYLES, TableMarkup } from "@/components/ui/table/tablePrimitives";
import { cn } from "@/components/ui/utils";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr } from "@/i18n";
import { removeRow } from "@/lib/rowRemoval";

export type ParticipantRole = "Reviewer" | "Approver";

/**
 * The reviewer or the approver of a training record, shown the way the Reviewers and Approvers tabs of a document revision show it.
 * The person is chosen in {@link ParticipantSelectDialog}, opened from the action row of the page.
 */
export function TrainingParticipantTab({ role, value, editable, onChange }: {
  role: ParticipantRole;
  value: TrainingPerson | null;
  editable: boolean;
  onChange: (person: TrainingPerson | null) => void;
}) {
  return (
    <div className="space-y-4">
      {value ? (
        <div className="border rounded-xl bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <TableMarkup.Root className="w-full">
              <TableMarkup.Head className="bg-slate-50 border-b border-slate-200">
                <TableMarkup.Row>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell10}>{tr("No.")}</TableMarkup.HeaderCell>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell12}>{tr("User")}</TableMarkup.HeaderCell>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell12}>{tr("Email")}</TableMarkup.HeaderCell>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell12}>{tr("Position")}</TableMarkup.HeaderCell>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell12}>{tr("Department")}</TableMarkup.HeaderCell>
                  <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell12}>{tr("Role")}</TableMarkup.HeaderCell>
                  {editable && <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell11}>{tr("Action")}</TableMarkup.HeaderCell>}
                </TableMarkup.Row>
              </TableMarkup.Head>
              <TableMarkup.Body className="divide-y divide-slate-200 bg-white">
                <TableMarkup.Row data-table-row={value.id} className="hover:bg-slate-50/80 transition-colors">
                  <TableMarkup.Cell className={TABLE_STYLES.cell5}>1</TableMarkup.Cell>
                  <TableMarkup.Cell className="py-2 px-2 sm:py-3.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                    <div className="font-medium text-slate-900">{value.fullName}</div>
                    <div className="text-2xs text-slate-500">{value.username}</div>
                  </TableMarkup.Cell>
                  <TableMarkup.Cell className={TABLE_STYLES.cell6}>{value.email}</TableMarkup.Cell>
                  <TableMarkup.Cell className={TABLE_STYLES.cell6}>{value.position}</TableMarkup.Cell>
                  <TableMarkup.Cell className={TABLE_STYLES.cell6}>{value.department}</TableMarkup.Cell>
                  <TableMarkup.Cell className="py-2 px-2 sm:py-3.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                    <Badge color={role === "Approver" ? "emerald" : "blue"} size="sm">{tr(role)}</Badge>
                  </TableMarkup.Cell>
                  {editable && (
                    <TableMarkup.Cell className="py-2 px-2 sm:py-3.5 sm:px-4 text-center whitespace-nowrap">
                      <Button
                        onClick={() => removeRow(value.id, () => onChange(null))}
                        variant="ghost"
                        size="icon-sm"
                        className="text-slate-400 hover:text-red-500 hover:bg-red-50"
                        title={tr(`Remove ${role.toLowerCase()}`)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableMarkup.Cell>
                  )}
                </TableMarkup.Row>
              </TableMarkup.Body>
            </TableMarkup.Root>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-12 p-4 md:p-5 bg-slate-50 border-2 border-dashed border-slate-200 rounded-xl">
          <div className="h-12 w-12 bg-white rounded-full shadow-sm flex items-center justify-center mb-3">
            <User className="h-6 w-6 text-slate-400" />
          </div>
          <p className="text-sm font-medium text-slate-500">{tr(`No ${role} Selected`)}</p>
        </div>
      )}
    </div>
  );
}

/** The server decides who is on the list (the permission of the step, never the preparer, never the person chosen for the other step). */
export function ParticipantSelectDialog({ role, description, load, initial, onClose, onSelect, warning }: {
  role: ParticipantRole; description: string; load: (search: string) => Promise<TrainingPerson[]>; initial: TrainingPerson | null; onClose: () => void; onSelect: (person: TrainingPerson) => void;
  /** A note about the chosen person; it never blocks the choice. */
  warning?: (person: TrainingPerson) => string | null;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TrainingPerson | null>(initial);
  const [people, setPeople] = useState<TrainingPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      loader.current(search.trim())
        .then((list) => { if (live) setPeople(list); })
        .catch(() => { if (live) setPeople([]); })
        .finally(() => { if (live) setLoading(false); });
    }, search.trim() ? SEARCH_DEBOUNCE_MS : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [search]);

  // A person chosen before but no longer eligible is not offered and cannot be committed again.
  const committable = selected && people.some((p) => p.id === selected.id) ? selected : null;

  const note = committable && warning?.(committable);

  return (
    <FormModal
      isOpen
      onClose={onClose}
      onConfirm={() => { if (committable) { onSelect(committable); onClose(); } }}
      title={tr(role === "Approver" ? "Select Approver" : "Select Reviewer")}
      description={description}
      confirmText={tr("Commit Selection")}
      confirmDisabled={!committable}
      size="lg"
    >
      <div className="space-y-4">
        {note && <WarningBanner variant="warning" role="status">{note}</WarningBanner>}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder={tr("Search by name, position, or department...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-4 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 placeholder:text-slate-400 transition-colors"
            autoFocus
          />
        </div>
        <div className="overflow-y-auto max-h-[350px] -mx-1 px-1 custom-scrollbar min-h-[150px]">
          {loading ? (
            <div className="text-center py-12 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <p className="text-sm font-semibold text-slate-900">{tr("Loading users...")}</p>
              <p className="text-xs text-slate-500 mt-1">{tr(`Please wait while we load ${role.toLowerCase()} candidates`)}</p>
            </div>
          ) : people.length > 0 ? (
            <div className="space-y-2">
              {people.map((person, index) => {
                const isSelected = selected?.id === person.id;
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => setSelected(isSelected ? null : person)}
                    className={cn(
                      "w-full flex items-center gap-3 py-2.5 px-3 rounded-lg transition-all group text-left border",
                      isSelected ? "bg-emerald-50 border-emerald-200 shadow-sm" : "bg-white border-slate-200 hover:border-emerald-500/30 hover:shadow-sm",
                    )}
                  >
                    <div className={cn(
                      "w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 transition-colors border",
                      isSelected ? "bg-emerald-100 border-emerald-200 text-emerald-700" : "bg-slate-100 border-slate-200 text-slate-500",
                    )}>
                      {isSelected ? <Check className="h-4 w-4" /> : index + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-slate-900 truncate text-xs md:text-sm">{person.fullName}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        <span className="text-emerald-600 font-medium mr-1.5">{person.employeeCode}</span>
                        • {person.position} • {person.department}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-12 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <div className="h-12 w-12 rounded-full bg-white shadow-sm flex items-center justify-center mx-auto mb-3">
                <User className="h-6 w-6 text-slate-300" />
              </div>
              <p className="text-sm font-semibold text-slate-900">{tr("No users found")}</p>
              <p className="text-xs text-slate-500 mt-1">{tr("Try a different search term")}</p>
            </div>
          )}
        </div>
      </div>
    </FormModal>
  );
}
