import { describe, expect, it } from 'vitest';
import { SYSTEM_PERMISSION_CATALOG } from '../permissions';

describe('permission catalogue names', () => {
  it('gives every permission its own display name, so an Access Profile editor never shows two identical rows', () => {
    const byLabel = new Map<string, string[]>();
    for (const permission of SYSTEM_PERMISSION_CATALOG) {
      const key = permission.label.trim().toLowerCase();
      byLabel.set(key, [...(byLabel.get(key) ?? []), permission.code]);
    }
    const duplicates = [...byLabel.entries()].filter(([, codes]) => codes.length > 1).map(([label, codes]) => `${label}: ${codes.join(', ')}`);
    expect(duplicates).toEqual([]);
  });

  it('gives every permission a description of at least one full sentence', () => {
    const short = SYSTEM_PERMISSION_CATALOG.filter((p) => p.description.trim().length < 20).map((p) => p.code);
    expect(short).toEqual([]);
  });
});
