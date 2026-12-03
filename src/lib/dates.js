// Calendar helpers. Days are stored as 'YYYY-MM-DD' (local date, no time).

const pad = n => String(n).padStart(2, '0')
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => iso(new Date())
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d) }

// Week runs Sunday to Saturday
export const weekStart = s => { const d = parse(s); d.setDate(d.getDate() - d.getDay()); return iso(d) }
export const weekDays = start => Array.from({ length: 7 }, (_, i) => addDays(start, i))

export const dow = s => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parse(s).getDay()]
export const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}` }
export const isWeekend = s => { const g = parse(s).getDay(); return g === 0 || g === 6 }
export const longDay = s => parse(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5)

// Does a (possibly repeating) calendar entry fall on this day?
export function occursOn(entry, day) {
  if (entry.day === day) return !(entry.skip_dates || []).includes(day)
  if (!entry.repeat) return false
  const diff = daysBetween(entry.day, day)
  if (diff < 0) return false
  if (entry.repeat_end && day > entry.repeat_end) return false
  if ((entry.skip_dates || []).includes(day)) return false
  const a = parse(entry.day), b = parse(day)
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()
  switch (entry.repeat) {
    case 'daily': return true
    case 'weekdays': return b.getDay() > 0 && b.getDay() < 6
    case 'weekly': return diff % 7 === 0
    case 'biweekly': return diff % 14 === 0
    case 'monthly': return a.getDate() === b.getDate()
    case 'yearly': return a.getDate() === b.getDate() && a.getMonth() === b.getMonth()
    case 'custom': {
      const n = Math.max(1, entry.repeat_interval || 1)
      if (entry.repeat_unit === 'day') return diff % n === 0
      if (entry.repeat_unit === 'week') return diff % (7 * n) === 0
      if (entry.repeat_unit === 'month') return a.getDate() === b.getDate() && months % n === 0
      if (entry.repeat_unit === 'year') return a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && (b.getFullYear() - a.getFullYear()) % n === 0
      return false
    }
    default: return false
  }
}

const DOWS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Google-style repeat choices for an entry that starts on this day
export function repeatOptions(day) {
  const d = parse(day)
  return [
    ['', 'Does not repeat'],
    ['daily', 'Daily'],
    ['weekdays', 'Every weekday (Monday to Friday)'],
    ['weekly', `Weekly on ${DOWS[d.getDay()]}`],
    ['biweekly', `Every 2 weeks on ${DOWS[d.getDay()]}`],
    ['monthly', `Monthly on day ${d.getDate()}`],
    ['yearly', `Yearly on ${MON[d.getMonth()]} ${d.getDate()}`],
    ['custom', 'Custom…'],
  ]
}

export function repeatLabel(r, e) {
  if (!r) return ''
  if (r === 'custom' && e) {
    const n = Math.max(1, e.repeat_interval || 1)
    const u = e.repeat_unit || 'week'
    return n === 1 ? `Every ${u}` : `Every ${n} ${u}s`
  }
  return { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', yearly: 'Yearly', custom: 'Custom' }[r] || ''
}

export const REPEATS = [['', 'Does not repeat'], ['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]
