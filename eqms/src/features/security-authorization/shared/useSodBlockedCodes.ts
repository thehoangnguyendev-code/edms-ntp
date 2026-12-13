import { useEffect, useMemo, useState } from "react";
import { settingsApi, type SodConstraintResponse } from "@/api/settings";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";

/**
 * The permissions that may not be ticked next to the ones already ticked: the other side of every active blocking Segregation of Duties rule.
 * A pair that is already ticked on both sides stays open, so that one side can be taken off. The server applies the same rules when rights reach a person.
 */
export function useSodBlockedCodes(selectedCodes: Set<string>, lockedCodes?: Set<string>, lockedNotes?: Map<string, string>) {
  const [rules, setRules] = useState<SodConstraintResponse[]>([]);
  useEffect(() => {
    let alive = true;
    settingsApi
      .listSodConstraintsPaged({ severity: "BLOCK", limit: 200 })
      .then((page) => alive && setRules(page.data.filter((rule) => rule.active && rule.severity === "BLOCK")))
      // Someone who may not read the rules still gets the server's refusal; the ticks are then not limited here.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const language = getCatalogLanguage();
  return useMemo(() => {
    void language;
    const codes = new Set(lockedCodes);
    const notes = new Map(lockedNotes);
    for (const rule of rules) {
      const pairs: [string, string, string][] = [
        [rule.permissionCodeA, rule.permissionNameA, rule.permissionCodeB],
        [rule.permissionCodeB, rule.permissionNameB, rule.permissionCodeA],
      ];
      for (const [held, heldName, other] of pairs) {
        if (!selectedCodes.has(held) || selectedCodes.has(other)) continue;
        codes.add(other);
        notes.set(other, trFormat("Cannot be ticked together with \"{name}\" (Segregation of Duties).", { name: tr(heldName) }));
      }
    }
    return { lockedCodes: codes, lockedNotes: notes };
  }, [rules, selectedCodes, lockedCodes, lockedNotes, language]);
}
