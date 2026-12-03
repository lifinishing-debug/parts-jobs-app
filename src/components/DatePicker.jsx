import { useEffect, useRef, useState } from 'react'
import { iso, parse, today, weekStart } from '../lib/dates'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/*
  Small month calendar like Google Calendar's. Click any day to jump to it.
  value: selected day 'YYYY-MM-DD'; week: highlight the Sun-Sat week of value; marks: Set of days with something on them.
*/
export function MonthCalendar({ value, week, marks, onPick }) {
  const v = parse(value || today())
  const [ym, setYm] = useState([v.getFullYear(), v.getMonth()])
  useEffect(() => { const d = parse(value || today()); setYm([d.getFullYear(), d.getMonth()]) }, [value])
  const [y, m] = ym
  const first = new Date(y, m, 1)
  const start = new Date(y, m, 1 - first.getDay())
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return iso(d) })
  const rows = [0, 1, 2, 3, 4, 5].map(r => cells.slice(r * 7, r * 7 + 7)).filter((r, i) => i < 5 || parse(r[0]).getMonth() === m)
  const t = today()
  const selWeek = week && value ? weekStart(value) : null
  const step = n => setYm(([yy, mm]) => { const d = new Date(yy, mm + n, 1); return [d.getFullYear(), d.getMonth()] })
  return (
    <div className="mcal">
      <div className="mcalhead">
        <b>{MONTHS[m]} {y}</b>
        <button aria-label="Previous month" onClick={() => step(-1)}>‹</button>
        <button aria-label="Next month" onClick={() => step(1)}>›</button>
      </div>
      <div className="mcalgrid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="mcaldow">{d}</span>)}
        {rows.map(r => r.map(d => {
          const out = parse(d).getMonth() !== m
          const inWeek = selWeek && weekStart(d) === selWeek
          const cls = ['mcalday', out && 'out', d === t && 'today', d === value && 'sel', inWeek && 'wk', inWeek && d === selWeek && 'wkstart', inWeek && parse(d).getDay() === 6 && 'wkend'].filter(Boolean).join(' ')
          return (
            <button key={d} className={cls} onClick={() => onPick(d)} aria-label={parse(d).toDateString()}>
              {parse(d).getDate()}
              {marks?.has(d) && <i />}
            </button>
          )
        }))}
      </div>
      <div className="mcalfoot">
        <button className="btn secondary small" onClick={() => onPick(t)}>Today</button>
        <input type="date" aria-label="Type a date" value={value || ''} onChange={e => e.target.value && onPick(e.target.value)} />
      </div>
    </div>
  )
}

/* Button that opens the month calendar under it */
export default function DatePickerButton({ label, value, week, marks, onPick, className = '' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className={'dpick ' + className} ref={ref}>
      <button className="dpickbtn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Pick a date">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4" /></svg>
        <span>{label}</span>
        <span className="dpickcaret">▾</span>
      </button>
      {open && (
        <div className="dpickpop">
          <MonthCalendar value={value} week={week} marks={marks} onPick={d => { setOpen(false); onPick(d) }} />
        </div>
      )}
    </div>
  )
}
