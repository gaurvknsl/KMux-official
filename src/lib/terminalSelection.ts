/** Keep the highlighted terminal selected when live results shift around it. */
export const selectTerminalResult = <T extends { id: string }>(
  results: readonly T[],
  selectedId: string | null,
  step: -1 | 0 | 1 = 0,
): T | undefined => {
  if (results.length === 0) {
    return undefined;
  }

  const selectedIndex = selectedId === null
    ? 0
    : Math.max(0, results.findIndex((result) => result.id === selectedId));
  const nextIndex = Math.max(0, Math.min(selectedIndex + step, results.length - 1));
  return results[nextIndex];
};
