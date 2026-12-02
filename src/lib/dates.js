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

// Does a (possibly repeating) personal item fall on this day?
export function occursOn(entry, day) {
  if (entry.day === day) return true
  if (!entry.repeat) return false
  const diff = daysBetween(entry.day, day)
  if (diff < 0) return false
  const a = parse(entry.day), b = parse(day)
  if (entry.repeat === 'weekly') return diff % 7 === 0
  if (entry.repeat === 'biweekly') return diff % 14 === 0
  if (entry.repeat === 'monthly') return a.getDate() === b.getDate()
  if (entry.repeat === 'yearly') return a.getDate() === b.getDate() && a.getMonth() === b.getMonth()
  return false
}

export const REPEATS = [['', 'Does not repeat'], ['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]
export const repeatLabel = r => (REPEATS.find(x => x[0] === r) || ['', ''])[1]
