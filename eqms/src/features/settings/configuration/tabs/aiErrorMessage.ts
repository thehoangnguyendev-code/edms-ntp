/** The sentence the server gave for a refused request, else a general one. */
export const aiErrorMessage = (error: unknown): string => {
  const data = (error as { response?: { data?: { message?: string; error?: { message?: string } } } })?.response?.data;
  return data?.error?.message || data?.message || 'The request could not be completed.';
};
