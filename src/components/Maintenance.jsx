import { useState } from 'react'
import { api, useData } from '../lib/data'
import { matches, money } from '../lib/format'
import { addDays, longDay, parse, today } from '../lib/dates'
import { Drawer, Empty, Field, HelpButton, Icon, useUI } from './ui'

const fmt = d => (d ? parse(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—')

/* Maintenance log: equipment, trucks, building. Office only; not part of profit. */
export default function MaintenancePage() {
  const { maint } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  const [item, setItem] = useState('')
  const items = [...new Set(maint.map(m => m.item))].sort((a, b) => a.localeCompare(b))
  const rows = maint.filter(m => (!item || m.item === item) && matches(q, m.item, m.work_done, m.done_by, m.notes))
  const t = today()
  const upcoming = maint.filter(m => m.next_due && !m.next_done).sort((a, b) => a.next_due.localeCompare(b.next_due))
  const total = rows.reduce((s, m) => s + (Number(m.cost) || 0), 0)

  return (
    <>
      <div className="pagehead">
        <h1>Maintenance</h1><div className="spacer" />
        <HelpButton title="Maintenance help">
          <p>• Log any upkeep: machines, tanks, trucks, the building. Add the date, what it was for, what was done, the cost and who did it.</p>
          <p>• Set a <b>next due</b> date and a grey reminder shows on the Calendar that day (office only; the driver never sees it). Click the reminder to open the entry.</p>
          <p>• When the next one is done, click <b>Done</b> in Coming up. It starts a new log entry for the same item and clears the reminder.</p>
          <p>• Costs here are just a record; they don’t change the Profit page.</p>
        </HelpButton>
        <button className="btn primary" onClick={() => openPanel({ type: 'maintenance-form' })}><Icon name="plus" size={16} /> Log maintenance</button>
      </div>

      {upcoming.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="cardhead">Coming up</div>
          <div>
            {upcoming.map(m => {
              const late = m.next_due < t, soon = !late && m.next_due <= addDays(t, 7)
              return (
                <div key={m.id} className="mrow">
                  <span className={'mdue' + (late ? ' late' : soon ? ' soon' : '')}>{late ? 'Overdue' : soon ? 'This week' : 'Due'} · {longDay(m.next_due)}</span>
                  <b>{m.item}</b>
                  <span className="muted small">last done {fmt(m.done_on)}{m.work_done ? ` · ${m.work_done}` : ''}</span>
                  <div className="spacer" />
                  <button className="btn secondary small" onClick={() => openPanel({ type: 'maintenance-form', id: m.id })}>Open</button>
                  <button className="btn primary small" onClick={() => openPanel({ type: 'maintenance-form', from: m.id })}>Done</button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="card">
        <div className="listtools">
          <input className="plaininput" placeholder="Search work, item, person…" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} />
          <select className="plaininput" value={item} onChange={e => setItem(e.target.value)} style={{ maxWidth: 240 }} aria-label="Item">
            <option value="">All items</option>
            {items.map(i => <option key={i}>{i}</option>)}
          </select>
          <div className="spacer" />
          <span className="muted small">{rows.length} {rows.length === 1 ? 'entry' : 'entries'} · {money(total)} spent</span>
        </div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>Date</th><th>Item</th><th>Work done</th><th className="num">Cost</th><th>Done by</th><th>Next due</th></tr></thead>
            <tbody>
              {rows.map(m => (
                <tr key={m.id} className="click" onClick={() => openPanel({ type: 'maintenance-form', id: m.id })}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmt(m.done_on)}</td>
                  <td><b>{m.item}</b></td>
                  <td>{m.work_done || '—'}{m.notes && <div className="muted small clip" title={m.notes}>{m.notes}</div>}</td>
                  <td className="num">{m.cost != null ? money(m.cost) : '—'}</td>
                  <td>{m.done_by || '—'}</td>
                  <td>{m.next_due ? (m.next_done ? <span className="muted">{fmt(m.next_due)} ✓</span> : fmt(m.next_due)) : '—'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="6"><Empty>{maint.length ? 'Nothing matches.' : 'No maintenance logged yet. Click “Log maintenance” to add the first entry.'}</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export function MaintenanceForm({ id, from, level, onClose }) {
  const { maint, reload } = useData()
  const { toast } = useUI()
  const rec = id ? maint.find(m => m.id === id) : null
  const prev = from ? maint.find(m => m.id === from) : null
  const [f, setF] = useState(() => ({
    done_on: rec?.done_on || today(),
    item: rec?.item || prev?.item || '',
    work_done: rec?.work_done || prev?.work_done || '',
    cost: rec?.cost ?? '',
    done_by: rec?.done_by || prev?.done_by || '',
    notes: rec?.notes || '',
    next_due: rec?.next_due || '',
    next_done: rec?.next_done || false,
  }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const set = k => e => { setErr(''); setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })) }
  const items = [...new Set(maint.map(m => m.item))].sort()

  const save = async () => {
    if (!f.item.trim()) return setErr('Enter what it was for')
    setSaving(true)
    try {
      const row = { ...f, cost: f.cost === '' ? null : Number(f.cost), next_due: f.next_due || null }
      await api.saveMaintenance(id || null, row)
      if (prev) await api.saveMaintenance(prev.id, { next_done: true })
      await reload()
      toast(id ? 'Saved' : 'Logged')
      onClose()
    } catch (e) { toast('Could not save: ' + e.message, 'error'); setSaving(false) }
  }
  const remove = async () => {
    if (!confirm('Delete this maintenance entry?')) return
    try { await api.deleteMaintenance(id); await reload(); toast('Deleted'); onClose() } catch (e) { toast('Could not delete: ' + e.message, 'error') }
  }

  return (
    <Drawer title={id ? 'Maintenance entry' : 'Log maintenance'} subtitle={prev ? `Next one for ${prev.item}` : null} level={level} onClose={onClose}
      footer={<>
        {id && <button className="btn ghost danger" onClick={remove}><Icon name="trash" size={16} /> Delete</button>}
        <div className="spacer" />
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="formgrid">
        <Field label="Date done"><input type="date" value={f.done_on} onChange={set('done_on')} /></Field>
        <Field label="What it was for"><input list="maintitems" value={f.item} onChange={set('item')} placeholder="Anodize line rectifier, Truck, Building…" autoFocus={!id} /></Field>
        <datalist id="maintitems">{items.map(i => <option key={i} value={i} />)}</datalist>
        <Field label="Work done" full><input value={f.work_done} onChange={set('work_done')} placeholder="Changed filters, oil change…" /></Field>
        <Field label="Cost"><input type="number" min="0" step="0.01" inputMode="decimal" value={f.cost} onChange={set('cost')} placeholder="0.00" /></Field>
        <Field label="Done by"><input value={f.done_by} onChange={set('done_by')} placeholder="Name or company" /></Field>
        <Field label="Next due" hint="Shows as a reminder on the Calendar that day"><input type="date" value={f.next_due} onChange={set('next_due')} /></Field>
        {f.next_due && <Field label="Next one"><label className="check" style={{ height: 38 }}><input type="checkbox" checked={f.next_done} onChange={set('next_done')} /> Already done (hide reminder)</label></Field>}
        <Field label="Notes" full><textarea rows="3" value={f.notes} onChange={set('notes')} /></Field>
      </div>
      {err && <div className="gerr" style={{ marginLeft: 0 }}>{err}</div>}
    </Drawer>
  )
}
