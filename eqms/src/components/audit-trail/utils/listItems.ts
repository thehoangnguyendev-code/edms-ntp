/** A value that says nothing: empty, "-", "null", "Not specified". */
export const isBlank = (value?: string | null): boolean => /^(|-|—|null|undefined|n\/a|not specified)$/i.test((value ?? "").trim());

/** Field names whose value is a list of names even when the names have spaces. */
const LIST_FIELD = /(permissions|codes|roles|members|users|recipients|fields|formats|departments|units|profiles|groups|sets|types|scopes|sites|positions)( › (added|removed))?$/i;

/** The entries of a list as it was written: separated by ";" (the server writes lists so), else by ",". */
export const splitItems = (value?: string | null): string[] =>
  isBlank(value) ? [] : (value as string).split((value as string).includes("; ") ? "; " : ", ").map((item) => item.trim()).filter(Boolean);

/**
 * The items of a value that is a list, so the screen shows one item per line; null for ordinary text.
 * A sentence with commas is not a list: without a list field name every item must be a code (no spaces).
 */
export const listItems = (field: string, value?: string | null): string[] | null => {
  if (isBlank(value)) return null;
  const items = splitItems(value);
  if (items.some((item) => item.length > 300)) return null;
  if (LIST_FIELD.test(field)) return items.length >= 2 ? items : null;
  return items.length >= 4 && items.every((item) => !/\s/.test(item)) ? items : null;
};

/** The items in the order to show: those only on this side first, so the difference is seen at once. */
export const orderByDifference = (items: string[], other: string[]): { item: string; differs: boolean }[] => {
  const there = new Set(other);
  const marked = items.map((item) => ({ item, differs: !there.has(item) }));
  return [...marked.filter((m) => m.differs), ...marked.filter((m) => !m.differs)];
};
