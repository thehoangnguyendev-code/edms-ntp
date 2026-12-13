import React from "react";
import { Link } from "react-router-dom";
import {  } from "lucide-react";
import { SuccessCheck } from "@/components/ui/success-check/SuccessCheck";
import { Badge } from "@/components/ui/badge/Badge";
import { ROUTES } from "@/config/routes";
import { tr } from "@/i18n";

/*
 * The requirements that functions of this system support, each with those functions. Add a line only for a function that exists:
 * the list is read during audits. It never states that the installation or the company complies; that is for validation and QA.
 */

interface Standard {
  id: string;
  /** The official name, shown as it is in both languages. */
  name: string;
  issuer: string;
  topic: string;
  functions: ReadonlyArray<{ text: string; clause?: string }>;
  link?: { to: string; text: string };
}

export const COMPLIANCE_STANDARDS: ReadonlyArray<Standard> = [
  {
    id: "part11",
    name: "FDA 21 CFR Part 11",
    issuer: "US FDA",
    topic: "Electronic records and electronic signatures",
    functions: [
      { text: "Access limited to named accounts by permission", clause: "§11.10(d)" },
      { text: "Audit Trail with old and new values, protected against change and deletion", clause: "§11.10(e)" },
      { text: "Electronic signature that shows the signer, the time and the meaning", clause: "§11.50" },
      { text: "Signing with the password of the account", clause: "§11.200" },
      { text: "Password rules, account lockout and two-factor authentication", clause: "§11.300" },
    ],
  },
  {
    id: "annex11",
    name: "EU GMP Annex 11",
    issuer: "European Commission",
    topic: "Computerised systems",
    functions: [
      { text: "Backup & Restore", clause: "§7.2" },
      { text: "Periodic review of the Audit Trail", clause: "§9" },
      { text: "Access control, Access Review and segregation of duties", clause: "§12" },
      { text: "Session lock when idle and a maximum session duration", clause: "§12" },
      { text: "Electronic signature linked to its record", clause: "§14" },
    ],
  },
  {
    id: "chapter4",
    name: "EU GMP Chapter 4",
    issuer: "European Commission",
    topic: "Documentation",
    functions: [
      { text: "Documents reviewed and approved before they become effective" },
      { text: "Revision history and withdrawal of obsolete versions" },
      { text: "Numbered controlled copies and their recall" },
      { text: "Periodic review of effective documents" },
    ],
  },
  {
    id: "alcoa",
    name: "ALCOA+ · PIC/S PI 041-1",
    issuer: "PIC/S",
    topic: "Data integrity",
    functions: [
      { text: "Every recorded action names the person who did it" },
      { text: "Times are taken from the server when the action happens" },
      { text: "Signatures and Audit Trail entries cannot be changed" },
      { text: "User accounts are never deleted" },
    ],
  },
  {
    id: "who",
    name: "WHO GMP · TRS 986 Annex 2",
    issuer: "WHO",
    topic: "Good manufacturing practices: documentation and training",
    functions: [
      { text: "Document Control" },
      { text: "Training Management with training records" },
    ],
  },
  {
    id: "ichq10",
    name: "ICH Q10",
    issuer: "ICH",
    topic: "Pharmaceutical quality system (document management and training only)",
    functions: [
      { text: "Document Control" },
      { text: "Training Management with training records" },
    ],
  },
  {
    id: "pdpl",
    name: "Vietnam Personal Data Protection Law",
    issuer: "Vietnam",
    topic: "Personal data",
    functions: [
      { text: "Data privacy notice in Vietnamese and English" },
      { text: "Personal data shown according to permission" },
    ],
    link: { to: ROUTES.PRIVACY_NOTICE, text: "Open the data privacy notice" },
  },
];

export const CompliancePanel: React.FC = () => (
  <div className="space-y-4">
    <p className="text-sm text-slate-600">
      {tr("Requirements that functions of this system support. This is not a certificate: compliance also needs validation of the installation and the procedures of the company.")}
    </p>
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {COMPLIANCE_STANDARDS.map((standard) => (
        <section key={standard.id} aria-label={standard.name} className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900">{standard.name}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{tr(standard.topic)}</p>
            </div>
            <Badge color="slate" size="sm">{tr(standard.issuer)}</Badge>
          </div>
          <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
            {standard.functions.map((item) => (
              <li key={item.text} className="flex items-start gap-1.5 text-sm text-slate-700">
                <SuccessCheck className="mt-0.5" />
                <span className="min-w-0 flex-1">{tr(item.text)}</span>
                {item.clause && <span className="shrink-0 text-xs text-slate-400">{item.clause}</span>}
              </li>
            ))}
          </ul>
          {standard.link && (
            <Link to={standard.link.to} className="mt-3 inline-block text-xs font-medium text-emerald-700 hover:underline">
              {tr(standard.link.text)}
            </Link>
          )}
        </section>
      ))}
    </div>
  </div>
);
