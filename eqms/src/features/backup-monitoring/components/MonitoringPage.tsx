import React from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { backupRestore } from "@/components/ui/breadcrumb/breadcrumbs/core";

/** Frame of a Backup & Restore screen: header and breadcrumb (Backup & Restore > the menu function > a detail). */
export const MonitoringPage: React.FC<{
  title: string;
  parent?: { label: string; path: string };
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, parent, actions, children }) => {
  const navigate = useNavigate();
  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 md:gap-6">
      <PageHeader title={title} breadcrumbItems={backupRestore(navigate, title, parent)} actions={actions} />
      {children}
    </div>
  );
};
