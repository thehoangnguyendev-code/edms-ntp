import React from "react";
import { SearchInput } from "@/components/ui/form/SearchInput";
import { Select } from "@/components/ui/select/Select";
import { TableEmptyState, TablePagination } from "@/components/ui/table";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { formatDate } from "@/utils/format";
import { tr, trFormat } from "@/i18n";
import licenses from "./licenses.json";

/** The groups of licenses.json, written by scripts/generate-licenses.mjs. */
const GROUP_LABELS: Record<string, string> = {
  platform: "Servers and platform",
  web: "Web application libraries",
  server: "Server libraries",
  charts: "Report chart service",
  converter: "Document converter",
  tools: "Build and test tools",
  assets: "Fonts and logos",
};

const ROWS = licenses.groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.id })));
const LICENSE_NAMES = [...new Set(ROWS.map((row) => row.license))].sort((a, b) => a.localeCompare(b));

const HEADER = "px-4 py-3 text-left text-2xs font-semibold uppercase tracking-wide text-slate-500 md:text-xs";

/** Every third-party component of the system with the licence it is used under. The list is fixed at build time, so it is filtered here. */
export const LicensesPanel: React.FC = () => {
  const [search, setSearch] = React.useState("");
  const [group, setGroup] = React.useState("");
  const [license, setLicense] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [perPage, setPerPage] = React.useState(20);

  const needle = search.trim().toLowerCase();
  const found = ROWS.filter((row) => (!group || row.group === group) && (!license || row.license === license) && (!needle || row.name.toLowerCase().includes(needle)));
  const totalPages = Math.max(1, Math.ceil(found.length / perPage));
  const current = Math.min(page, totalPages);
  const shown = found.slice((current - 1) * perPage, current * perPage);

  /** A new filter starts again at the first page. */
  const filterBy = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SearchInput value={search} onChange={filterBy(setSearch)} placeholder={tr("Search components")} ariaLabel={tr("Search components")} />
        <Select
          aria-label={tr("Group")}
          value={group}
          onChange={filterBy(setGroup)}
          options={[{ value: "", label: tr("All groups") }, ...licenses.groups.map(({ id }) => ({ value: id, label: tr(GROUP_LABELS[id]) }))]}
        />
        <Select
          aria-label={tr("License")}
          value={license}
          onChange={filterBy(setLicense)}
          enableSearch
          options={[{ value: "", label: tr("All licenses") }, ...LICENSE_NAMES.map((name) => ({ value: name, label: name, raw: true }))]}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="overflow-x-auto">
          <TableMarkup.Root className="w-full min-w-[720px]">
            <TableMarkup.Head className="bg-slate-50">
              <TableMarkup.Row>
                {["Component", "Version", "License", "Group"].map((heading) => (
                  <TableMarkup.HeaderCell key={heading} scope="col" className={HEADER}>{tr(heading)}</TableMarkup.HeaderCell>
                ))}
              </TableMarkup.Row>
            </TableMarkup.Head>
            <TableMarkup.Body className="divide-y divide-slate-100">
              {shown.map((row) => (
                <TableMarkup.Row key={`${row.group}:${row.name}@${row.version}`}>
                  <TableMarkup.Cell className="break-all px-4 py-3 text-sm font-medium text-slate-900">{row.name}</TableMarkup.Cell>
                  <TableMarkup.Cell className="whitespace-nowrap px-4 py-3 text-sm text-slate-600">{row.version}</TableMarkup.Cell>
                  <TableMarkup.Cell className="px-4 py-3 text-sm text-slate-700">{row.license}</TableMarkup.Cell>
                  <TableMarkup.Cell className="px-4 py-3 text-sm text-slate-500">{tr(GROUP_LABELS[row.group])}</TableMarkup.Cell>
                </TableMarkup.Row>
              ))}
              {!shown.length && (
                <TableMarkup.Row>
                  <TableMarkup.Cell colSpan={4}><TableEmptyState /></TableMarkup.Cell>
                </TableMarkup.Row>
              )}
            </TableMarkup.Body>
          </TableMarkup.Root>
        </div>
        <TablePagination
          currentPage={current}
          totalPages={totalPages}
          totalItems={found.length}
          itemsPerPage={perPage}
          onPageChange={setPage}
          onItemsPerPageChange={(value) => {
            setPerPage(value);
            setPage(1);
          }}
        />
      </div>

      <p className="text-xs text-slate-500">{trFormat("List made on {date} from the installed packages.", { date: formatDate(licenses.generatedOn) })}</p>
    </div>
  );
};
