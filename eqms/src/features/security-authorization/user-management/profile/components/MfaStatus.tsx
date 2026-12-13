import React from "react";
import { Badge } from "@/components/ui/badge/Badge";
import type { User } from "@/types/userManagement.types";
import { tr } from "@/i18n";

/** The second-factor methods an account signs in with: the authenticator app (mfaEnabled) and the code sent by e-mail (mfaEmailFallbackEnabled). Both can be on. */
export const mfaMethodsOf = (user: Pick<User, "mfaEnabled" | "mfaEmailFallbackEnabled">): Array<"app" | "email"> => [
  ...(user.mfaEnabled ? (["app"] as const) : []),
  ...(user.mfaEmailFallbackEnabled ? (["email"] as const) : []),
];

const METHOD_LABEL = { app: "Authenticator App", email: "Email" } as const;

/** Whether MFA is on for the account and by which method; "Not enabled" when neither is. */
export const MfaStatus: React.FC<{ user: Pick<User, "mfaEnabled" | "mfaEmailFallbackEnabled" | "mfaSetupRequired"> }> = ({ user }) => {
  const methods = mfaMethodsOf(user);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {methods.length === 0 && <Badge size="sm" color="slate">{tr("Not enabled")}</Badge>}
      {methods.map((method) => (
        <Badge key={method} size="sm" color="emerald">{tr(METHOD_LABEL[method])}</Badge>
      ))}
      {/* MFA is required of this person (by the system or by the Admin) and the authenticator app is not set up yet. */}
      {user.mfaSetupRequired && <Badge size="sm" color="red">{tr("Required, not enrolled")}</Badge>}
    </span>
  );
};
