const dayNumber = (isoDate: string): number => Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);

/**
 * dates: calendar days (YYYY-MM-DD) on which the user solved at least one problem.
 * today: the user's local calendar day. A streak stays alive if the user solved something today or yesterday.
 */
export function computeStreaks(dates: string[], today: string): { current: number; longest: number } {
  const days = [...new Set(dates.map(dayNumber))].sort((a, b) => a - b);
  if (days.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  const have = new Set(days);
  const t = dayNumber(today);
  let cursor = have.has(t) ? t : t - 1;
  let current = 0;
  while (have.has(cursor)) {
    current++;
    cursor--;
  }
  return { current, longest };
}
