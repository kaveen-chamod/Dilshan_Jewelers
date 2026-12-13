const weekdayFormatter = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  timeZone: 'UTC',
})

export function getWeeklyCollectionData(today, weeklyBreakdown = []) {
  const endDate = new Date(`${today}T00:00:00.000Z`)
  if (Number.isNaN(endDate.getTime())) {
    throw new TypeError('Dashboard date must be a valid date-only value.')
  }

  const amountsByDate = new Map(
    weeklyBreakdown.map(({ date, amountCents }) => [date, amountCents]),
  )

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(endDate)
    date.setUTCDate(endDate.getUTCDate() - (6 - index))
    const dateKey = date.toISOString().slice(0, 10)

    return {
      date: dateKey,
      day: weekdayFormatter.format(date),
      amountCents: amountsByDate.get(dateKey) || 0,
    }
  })
}
