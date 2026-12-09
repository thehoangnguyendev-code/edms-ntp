import { useViewState } from "@/hooks/useViewState";
import { tr as __ariaTr } from "@/i18n";
import React from "react";
import { useNavigate } from "react-router-dom";
import { AppWindow, Coffee, Database, GitBranch, HardDrive, Layers, Route, Scale, Server, ShieldCheck, Stamp, Zap } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Badge } from "@/components/ui/badge/Badge";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { systemInformation } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { Card, KpiStrip, type KpiCellData } from "@/components/dashboard/dashboardUi";
import { PanelError, RowsSkeleton } from "@/components/dashboard/dashboardParts";
import { cn } from "@/components/ui/utils";
import { ROUTES } from "@/config/routes";
import { systemInfoApi, type SystemInfoResponse } from "@/features/settings/api/systemInfo";
import { formatDateTime } from "@/utils/format";
import metadata from "../../../../metadata.json";
import packageJson from "../../../../package.json";
import reactRouterIcon from "@/assets/images/tech/react-router.svg";
import javaIcon from "@/assets/images/tech/java.svg";
import springBootIcon from "@/assets/images/tech/spring-boot.svg";
import springFrameworkIcon from "@/assets/images/tech/spring-framework.svg";
import springSecurityIcon from "@/assets/images/tech/spring-security.svg";
import hibernateIcon from "@/assets/images/tech/hibernate.svg";
import postgresqlIcon from "@/assets/images/tech/postgresql.svg";
import flywayIcon from "@/assets/images/tech/flyway.svg";
import tomcatIcon from "@/assets/images/tech/tomcat.svg";
import redisIcon from "@/assets/images/tech/redis.svg";
import minioIcon from "@/assets/images/tech/minio.svg";
import { tr, getCatalogLanguage } from "@/i18n";
import { LicensesPanel } from "./LicensesPanel";
import { CompliancePanel } from "./CompliancePanel";
import { useTabFromAddress } from "@/hooks/useTabFromAddress";

/* ------------------------------------------------------------------ */
/*  Brand logo marks (inline SVG — crisp, offline, CSP-safe)          */
/* ------------------------------------------------------------------ */

type MarkProps = { className?: string };

const ReactMark: React.FC<MarkProps> = ({ className }) => (
  <svg viewBox="-11.5 -10.23174 23 20.46348" className={className} aria-hidden="true">
    <circle r="2.05" fill="#61DAFB" />
    <g stroke="#61DAFB" strokeWidth="1" fill="none">
      <ellipse rx="11" ry="4.2" />
      <ellipse rx="11" ry="4.2" transform="rotate(60)" />
      <ellipse rx="11" ry="4.2" transform="rotate(120)" />
    </g>
  </svg>
);

const ViteMark: React.FC<MarkProps> = ({ className }) => (
  <svg viewBox="0 0 410 404" className={className} aria-hidden="true">
    <path
      d="M399.641 59.5246L215.643 388.545C211.844 395.338 202.084 395.378 198.228 388.618L10.5817 59.5563C6.38087 52.1896 12.6802 43.2665 21.0281 44.7586L205.223 77.6824C206.398 77.8924 207.601 77.8904 208.776 77.6763L389.119 44.8058C397.439 43.2894 403.768 52.1587 399.641 59.5246Z"
      fill="url(#vite-mesh)"
    />
    <path
      d="M292.965 1.5744L156.801 28.2552C154.563 28.6937 152.906 30.5903 152.771 32.8664L144.395 174.33C144.198 177.662 147.258 180.248 150.51 179.498L188.42 170.749C191.967 169.931 195.172 173.055 194.443 176.622L183.18 231.775C182.422 235.487 185.907 238.661 189.532 237.56L212.947 230.446C216.577 229.344 220.065 232.527 219.297 236.242L201.398 322.875C200.278 328.294 207.486 331.249 210.492 326.603L212.5 323.5L323.454 102.072C325.312 98.3645 322.108 94.137 318.036 94.9228L279.014 102.454C275.347 103.161 272.227 99.746 273.262 96.1583L298.731 7.86689C299.767 4.27314 296.636 0.855181 292.965 1.5744Z"
      fill="url(#vite-flame)"
    />
    <defs>
      <linearGradient id="vite-mesh" x1="6" y1="33" x2="235" y2="344" gradientUnits="userSpaceOnUse">
        <stop stopColor="#41D1FF" />
        <stop offset="1" stopColor="#BD34FE" />
      </linearGradient>
      <linearGradient id="vite-flame" x1="194.651" y1="8.818" x2="236.076" y2="292.989" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFEA83" />
        <stop offset="0.083" stopColor="#FFDD35" />
        <stop offset="1" stopColor="#FFA800" />
      </linearGradient>
    </defs>
  </svg>
);

const TypeScriptMark: React.FC<MarkProps> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#3178C6"
      d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.302.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z"
    />
  </svg>
);

/**
 * The official logos of the other technologies, as files (Devicon, MIT; Simple Icons, CC0, in the brand colour). An image never runs code,
 * and the files are served by the application itself, so no network or CSP exception is needed.
 */
const imageMark = (src: string): React.FC<MarkProps> => {
  const Mark: React.FC<MarkProps> = ({ className }) => <img src={src} alt="" aria-hidden="true" className={cn("object-contain", className)} />;
  return Mark;
};
const ReactRouterMark = imageMark(reactRouterIcon);
const PostgresMark = imageMark(postgresqlIcon);

/* ------------------------------------------------------------------ */
/*  Static frontend data (read from package.json / metadata.json)     */
/* ------------------------------------------------------------------ */

const stripRange = (v: string) => v.replace(/^[\^~]/, "");

const FRONTEND_STACK = [
  { id: "react", name: "React", category: "UI Runtime", version: packageJson.dependencies.react, Mark: ReactMark },
  { id: "react-router", name: "React Router", category: "Client Routing", version: packageJson.dependencies["react-router-dom"], Mark: ReactRouterMark },
  { id: "vite", name: "Vite", category: "Build Tooling", version: packageJson.devDependencies.vite, Mark: ViteMark },
  { id: "typescript", name: "TypeScript", category: "Type System", version: packageJson.devDependencies.typescript, Mark: TypeScriptMark },
] as const;

const BACKEND_MARKS: Record<string, React.FC<MarkProps>> = {
  java: imageMark(javaIcon),
  "spring-boot": imageMark(springBootIcon),
  "spring-framework": imageMark(springFrameworkIcon),
  "spring-security": imageMark(springSecurityIcon),
  hibernate: imageMark(hibernateIcon),
  postgresql: PostgresMark,
  "postgresql-jdbc": PostgresMark,
  flyway: imageMark(flywayIcon),
  tomcat: imageMark(tomcatIcon),
  // Lettuce is the Redis client of the server; it has no logo of its own, the tile shows Redis.
  lettuce: imageMark(redisIcon),
  minio: imageMark(minioIcon),
};

const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  "Language / Runtime": Coffee,
  Security: ShieldCheck,
  Persistence: Database,
  Database: Database,
  "Database Driver": Database,
  "Schema Migration": GitBranch,
  "Embedded Web Server": Server,
  "Cache / Rate Limiting": Zap,
  "Object Storage": HardDrive,
};

/* ------------------------------------------------------------------ */
/*  Building blocks                                                   */
/* ------------------------------------------------------------------ */

const Field: React.FC<{ label: string; value: React.ReactNode; mono?: boolean }> = ({ label, value, mono }) => (
  <div className="flex flex-col gap-0.5 border-b border-slate-100 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
    <dt className="shrink-0 pt-0.5 text-xs font-medium text-slate-500">{label}</dt>
    <dd className={cn("min-w-0 break-words text-sm font-medium text-slate-900 sm:text-right", mono && "font-mono text-xs text-slate-700")}>{value}</dd>
  </div>
);

/** Label and value pairs in two columns from `md`, one column below it. */
const FieldGrid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <dl className="grid grid-cols-1 gap-x-8 md:grid-cols-2">{children}</dl>
);

const TechTile: React.FC<{
  name: string;
  category: string;
  version: string;
  Mark?: React.FC<MarkProps>;
  FallbackIcon?: React.ComponentType<{ className?: string }>;
}> = ({ name, category, version, Mark, FallbackIcon = Layers }) => (
  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-emerald-200 hover:bg-emerald-50/30">
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-slate-50">
      {Mark ? <Mark className="h-7 w-7" /> : <FallbackIcon className="h-5 w-5 text-slate-500" />}
    </div>
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium text-slate-900">{name}</p>
      <p className="truncate text-2xs font-medium uppercase tracking-wide text-slate-500">{tr(category)}</p>
    </div>
    <Badge color="slate" size="sm">{version}</Badge>
  </div>
);

const formatBytes = (n: number) => {
  if (!n || n < 0) return "—";
  const mb = n / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`;
};

/* ------------------------------------------------------------------ */
/*  View                                                              */
/* ------------------------------------------------------------------ */

type TabId = "application" | "server" | "database" | "stack" | "compliance" | "licenses" | "routing";

const TABS: readonly TabItem[] = [
  { id: "application", get label() { return tr("Application"); }, icon: AppWindow },
  { id: "server", label: "Server", icon: Server },
  { id: "database", label: "Database", icon: Database },
  { id: "stack", get label() { return tr("Technology Stack"); }, icon: Layers },
  { id: "compliance", get label() { return tr("Compliance"); }, icon: Stamp },
  { id: "licenses", get label() { return tr("Licenses"); }, icon: Scale },
  { id: "routing", label: "Routing", icon: Route },
];

const TAB_PREFIX = "system-info-tab";
const PANEL_PREFIX = "system-info-panel";

/**
 * Facts about this system, read only: what runs, in which version, on what. Nothing here watches the system — no live gauge,
 * no running counter, no threshold colour. The four versions people look up most sit on top; the rest is one topic per tab.
 */
export const SystemInformationView: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = React.useState<SystemInfoResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [tab, setTab] = useViewState<TabId>("SystemInformationView.tab", "application");
  useTabFromAddress(TABS.map((item) => item.id as TabId), setTab);

  const load = React.useCallback(() => {
    setLoading(true);
    setError(false);
    systemInfoApi
      .get()
      .then(setData)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const server = data?.server;
  const db = data?.database;
  const ready = !loading && !error && !!server && !!db && !!data;

  // Only facts the server reported or the build carries; nothing here is estimated.
  const cells = React.useMemo<KpiCellData[]>(() => {
    if (!server || !db) return [];
    return [
      { title: tr("Application version"), accent: "#10b981", value: packageJson.version, footValue: import.meta.env.MODE, footLabel: "runtime mode" },
      { title: tr("Backend version"), accent: "#3b82f6", value: server.version, footValue: server.activeProfiles.length ? server.activeProfiles.join(", ") : "default", footLabel: "active profiles" },
      { title: tr("Schema migration"), accent: "#8b5cf6", value: `v${db.schemaMigrationVersion}`, footValue: db.appliedMigrations, footLabel: "applied migrations" },
      { title: "Database", accent: "#f59e0b", value: stripRange(db.productVersion).split(" ")[0], footValue: db.product, footLabel: "engine" },
    ];
  }, [server, db, getCatalogLanguage()]);

  const panel = (() => {
    if (tab === "application") {
      return (
        <>
          <FieldGrid>
            <Field label={tr("Application name")} value={metadata.name} />
            <Field label={tr("Frontend version")} value={packageJson.version} mono />
            <Field label={tr("Package name")} value={packageJson.name} mono />
            <Field label={tr("Module type")} value={packageJson.type} />
            <Field label={tr("Runtime mode")} value={import.meta.env.MODE} />
            <Field label={tr("Private package")} value={String(packageJson.private)} />
          </FieldGrid>
          <div className="py-2.5">
            <p className="mb-1 text-xs font-medium text-slate-500">{tr("Description")}</p>
            <p className="text-sm leading-relaxed text-slate-700">{metadata.description}</p>
          </div>
        </>
      );
    }
    if (tab === "compliance") return <CompliancePanel />;
    if (tab === "licenses") return <LicensesPanel />;
    if (tab === "routing") {
      return (
        <FieldGrid>
          <Field label={tr("System information route")} value={ROUTES.SETTINGS.SYSTEM_INFO} mono />
          <Field label={tr("Settings route keys")} value={String(Object.keys(ROUTES.SETTINGS).length)} />
          <Field label={tr("Top-level route groups")} value={String(Object.keys(ROUTES).length)} />
        </FieldGrid>
      );
    }
    // The server, database and stack tabs need what the server reported.
    if (loading) return <RowsSkeleton rows={5} />;
    if (!ready || !server || !db || !data) return <p className="py-2 text-sm text-slate-500">{tr("Server information is not available.")}</p>;
    if (tab === "server") {
      return (
        <FieldGrid>
          <Field label={tr("Service name")} value={server.applicationName} mono />
          <Field label={tr("Backend version")} value={server.version} mono />
          <Field label={tr("Active profiles")} value={server.activeProfiles.length ? server.activeProfiles.join(", ") : "default"} mono />
          <Field label={tr("Java")} value={`${server.javaVersion} · ${server.javaVendor}`} />
          <Field label="JVM" value={server.jvmName} />
          <Field label={tr("Operating system")} value={`${server.osName} (${server.osArch})`} />
          <Field label="CPU" value={`${server.availableProcessors} vCPU`} />
          <Field label={tr("Max heap")} value={formatBytes(server.heapMaxBytes)} />
          <Field label={tr("Time zone")} value={server.timeZone} />
          <Field label={tr("Started at")} value={formatDateTime(server.startedAt)} />
        </FieldGrid>
      );
    }
    if (tab === "database") {
      return (
        <FieldGrid>
          <Field label={tr("Engine")} value={`${db.product} ${stripRange(db.productVersion).split(" ")[0]}`} />
          <Field label={tr("Full version")} value={db.productVersion} mono />
          <Field label={tr("JDBC driver")} value={`${db.driverName} ${db.driverVersion}`} />
          <Field label={tr("Schema migration")} value={`v${db.schemaMigrationVersion}`} mono />
          <Field label={tr("Applied migrations")} value={String(db.appliedMigrations)} />
          <Field label={tr("Connection pool size")} value={db.poolMax == null ? "—" : `${db.poolMax} max`} />
        </FieldGrid>
      );
    }
    return (
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-2xs font-semibold uppercase tracking-wide text-slate-500">{tr("Frontend")}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {FRONTEND_STACK.map(({ id, name, category, version, Mark }) => (
              <TechTile key={id} name={name} category={category} version={stripRange(version)} Mark={Mark} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-2xs font-semibold uppercase tracking-wide text-slate-500">{tr("Backend")}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.techStack.map((t) => (
              <TechTile key={t.id} name={t.name} category={t.category} version={t.version} Mark={BACKEND_MARKS[t.id]} FallbackIcon={CATEGORY_ICON[t.category] ?? Layers} />
            ))}
          </div>
        </div>
      </div>
    );
  })();

  return (
    <div className="flex w-full flex-1 flex-col space-y-4 md:space-y-6">
      <PageHeader title={tr("System Information")} breadcrumbItems={systemInformation(navigate)} />

      {loading && (
        <Card aria-label={tr("Reading server information")}>
          <RowsSkeleton rows={5} />
        </Card>
      )}

      {!loading && error && (
        <Card role="alert" className="border-red-200">
          <PanelError message={tr("Unable to load server and database information.")} onRetry={load} />
        </Card>
      )}

      {ready && <KpiStrip cells={cells} label={tr("Version summary")} />}

      <Card aria-label={tr("System details")}>
        <TabNav
          tabs={TABS}
          activeTab={tab}
          onChange={(id) => setTab(id as TabId)}
          variant="underline"
          ariaLabel={__ariaTr("System details")}
          tabIdPrefix={TAB_PREFIX}
          panelIdPrefix={PANEL_PREFIX}
          className="max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-32px),transparent)]"
        />
        <div role="tabpanel" id={`${PANEL_PREFIX}-${tab}`} aria-labelledby={`${TAB_PREFIX}-${tab}`} className="p-4 md:p-5">
          {panel}
        </div>
      </Card>
    </div>
  );
};
