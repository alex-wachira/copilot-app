// Build fake logged shifts for tests
const H = 3600e3
export function makeShift({ daysAgo = 0, hours = 3, trips = [], expenses = [], start, end, startOdo, endOdo } = {}) {
  // Default: a shift ending now, but never starting before local midnight of its day,
  // so "today" tests don't fail when the suite runs just after midnight.
  const dayStart = new Date(Date.now() - daysAgo * 864e5); dayStart.setHours(0, 1, 0, 0)
  const st = start ? new Date(start)
    : new Date(Math.max(Date.now() - daysAgo * 864e5 - hours * H, dayStart.getTime()))
  const en = end ? new Date(end) : new Date(st.getTime() + hours * H)
  return {
    id: crypto.randomUUID(),
    startTime: st.toISOString(),
    endTime: en.toISOString(),
    startingMileage: startOdo || 0,
    endingMileage: endOdo || 0,
    trips: trips.map(([platform, payout, tip, miles], i) => ({
      id: crypto.randomUUID(), platform, payout, tip, miles,
      loggedAt: new Date(st.getTime() + (i + 1) * 0.25 * H).toISOString(),
    })),
    expenses: expenses.map(([category, amount]) => ({
      id: crypto.randomUUID(), category, amount, loggedAt: st.toISOString(),
    })),
  }
}
export function saveHistory(shifts, user = 'u1') {
  localStorage.setItem(`copilot_shift_history:${user}`, JSON.stringify(shifts))
}
