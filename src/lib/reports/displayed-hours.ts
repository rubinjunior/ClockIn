export function displayedWorkedMinutes(workedMinutes: number, vacationMinutes: number) {
  const worked = Number.isFinite(workedMinutes) ? Math.max(0, Math.round(workedMinutes)) : 0;
  const vacation = Number.isFinite(vacationMinutes) ? Math.max(0, Math.round(vacationMinutes)) : 0;
  return worked + vacation;
}
