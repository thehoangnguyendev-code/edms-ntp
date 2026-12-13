export const resolvePermissionAliasCodes = (code: string): string[] => {
  // Authorization is deliberately exact and fail-closed. Historical aliases
  // remain descriptive migration metadata only and never grant runtime access.
  return [code];
};
