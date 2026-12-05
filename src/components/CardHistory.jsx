import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useData } from '../lib/data'

/*
  Calendar card history: who moved a card, changed a status, marked HOT/issue, added or removed it.
  The database writes these rows itself (table card_history), so nothing can skip it.
*/

const when = iso => {
  const d = new Date(iso)
  const now = new Date()
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === now.toDateString()) return time
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return `yesterday ${time}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${time}`
}
const first = name => (name || 'Someone').split(' ')[0]

// One move of a 3-part job writes 3 rows: show them as one line with the part numbers
export function collapse(rows) {
  const out = []
  for (const r of rows) {
    const prev = out[out.length - 1]
    if (prev && prev.who_name === r.who_name && prev.action === r.action && prev.detail === r.detail &&
        (prev.job_id || prev.entry_id) === (r.job_id || r.entry_id) && Math.abs(new Date(prev.at) - new Date(r.at)) < 5000) {
      if (r.part_label && !prev.parts.includes(r.part_label)) prev.parts.push(r.part_label)
    } else out.push({ ...r, parts: r.part_label ? [r.part_label] : [] })
  }
  return out
}

function load({ jobId, entryId, limit }) {
  let q = supabase.from('card_history').select('*')
  if (jobId) q = q.eq('job_id', jobId)
  if (entryId) q = q.eq('entry_id', entryId)
  return q.order('at', { ascending: false }).limit(limit).then(({ data }) => (data || [])
    .filter(r => (!jobId || r.job_id === jobId) && (!entryId || r.entry_id === entryId))
    .sort((a, b) => new Date(b.at) - new Date(a.at)))
}

/* In a card's pop-up: the last change, and a link to the card's full history */
export function CardHistory({ jobId, entryId, refresh = '', showParts = true }) {
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(false)
  // Check right away, again shortly after a change (the save may still be on its way),
  // and every few seconds while the pop-up is open (changes by others show up too)
  useEffect(() => {
    let off = false
    const get = () => load({ jobId, entryId, limit: 60 }).then(r => { if (!off) setRows(collapse(r)) })
    const timers = [0, 900, 2500].map(ms => setTimeout(get, ms))
    const poll = setInterval(get, 5000)
    return () => { off = true; timers.forEach(clearTimeout); clearInterval(poll) }
  }, [jobId, entryId, refresh])
  if (!rows || !rows.length) return null
  const line = r => <>{r.detail}{showParts && r.parts.length ? <span className="muted"> ({r.parts.join(', ')})</span> : null} <span className="chwho">by {first(r.who_name)} · {when(r.at)}</span></>
  return (
    <div className="cardhist">
      <div className="chlast">{line(rows[0])}</div>
      {rows.length > 1 && <button className="chlink" onClick={() => setOpen(o => !o)}>{open ? 'Hide history' : `History (${rows.length})`}</button>}
      {open && <ul className="chlist">{rows.slice(1, 30).map(r => <li key={r.id}>{line(r)}</li>)}</ul>}
    </div>
  )
}

/* Settings: every calendar change, newest first (trial: see if the owner wants it here) */
export function CardHistoryCard() {
  const { jobById } = useData()
  const [rows, setRows] = useState(null)
  const [who, setWho] = useState('')
  const [n, setN] = useState(100)
  useEffect(() => { load({ limit: n }).then(r => setRows(collapse(r))) }, [n])
  const people = useMemo(() => [...new Set((rows || []).map(r => r.who_name).filter(Boolean))].sort(), [rows])
  const shown = (rows || []).filter(r => !who || r.who_name === who)
  return (
    <div className="card" style={{ maxWidth: 900, marginTop: 16 }}>
      <div className="cardhead">Calendar history <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Trial: who changed what on the calendar</span></div>
      <div style={{ padding: 20 }}>
        <p className="muted small" style={{ marginTop: 0 }}>Who moved calendar cards, changed a status, marked HOT or issue, or added and removed calendar items. Recorded automatically. Each card’s pop-up also shows its own history.</p>
        <div className="listtools" style={{ marginBottom: 8 }}>
          <select value={who} onChange={e => setWho(e.target.value)} aria-label="Person">
            <option value="">Everyone</option>
            {people.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        {!rows ? <div className="muted">Loading…</div> : !shown.length ? <div className="muted">Nothing recorded yet.</div> : (
          <table className="chtable">
            <thead><tr><th>When</th><th>Who</th><th>Card</th><th>What</th></tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id}>
                <td>{when(r.at)}</td>
                <td>{r.who_name}</td>
                <td>{r.job_id ? `Job ${jobById[r.job_id]?.job_number || '(deleted)'}` : r.part_label || 'Calendar item'}{r.job_id && r.parts.length ? <span className="muted small"> · {r.parts.join(', ')}</span> : null}</td>
                <td>{r.detail}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {rows && rows.length >= n - 5 && <button className="btn secondary small" style={{ marginTop: 10 }} onClick={() => setN(x => x + 200)}>Show older</button>}
      </div>
    </div>
  )
}
