const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

type CalendarDate = {
  year: number
  month: number
  day: number
}

function parseDateOnly(value: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return null

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (day > daysInMonth) return null
  return { year, month, day }
}

function formatCalendarDate(date: CalendarDate): string {
  return `${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${String(date.year).padStart(4, '0')}`
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return ''

  const dateOnly = parseDateOnly(value)
  if (dateOnly) return formatCalendarDate(dateOnly)
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return dateFormatter.format(date)
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return ''

  const dateOnly = parseDateOnly(value)
  if (dateOnly) return formatCalendarDate(dateOnly)
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return dateTimeFormatter.format(date)
}

export function todayIsoDate(now = new Date()): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

const relativeDay = new Intl.RelativeTimeFormat('vi-VN', { numeric: 'auto' })

export function formatRecentMemoryDate(value: string, today: string | null): string {
  if (!parseDateOnly(value.slice(0, 10))) return ''
  const dateOnly = value.length === 10
  if (!today) return dateOnly ? formatDate(value) : ''

  const isoDay = dateOnly ? value : todayIsoDate(new Date(value))
  const label = formatDate(isoDay)
  if (!label) return ''
  const days = (Date.parse(isoDay) - Date.parse(today)) / 86_400_000
  return `${label} (${relativeDay.format(days, 'day')})`
}

export function initials(name: string | null | undefined, fallback: string): string {
  const trimmed = name?.trim()
  if (!trimmed) return fallback.slice(0, 2).toUpperCase()
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  const first = parts[0]?.[0] ?? ''
  const last = parts[parts.length - 1]?.[0] ?? ''
  return `${first}${last}`.toUpperCase()
}
