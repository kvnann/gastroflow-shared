/** Statutory minimum vacation days per year (BUrlG §3, pro rata): 4 per working day per week. */
export function minimumVacationDays(workingDaysPerWeek: number): number {
  if (!Number.isInteger(workingDaysPerWeek) || workingDaysPerWeek < 1 || workingDaysPerWeek > 6) {
    throw new RangeError('workingDaysPerWeek must be an integer between 1 and 6');
  }
  return 4 * workingDaysPerWeek;
}
