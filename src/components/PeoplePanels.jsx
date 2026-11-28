import { useState } from 'react'
import { api, useData } from '../lib/data'
import { dateFmt, money, money0, pct } from '../lib/format'
import { Drawer, Empty, Field, Icon, Pill, Stat, useUI } from './ui'

/* Customer: their jobs, their parts, and totals */
export function CustomerPanel({ id, level, onClose }) {
  const { customerById, jobs, parts, lines, reload } = useData()
  const { openPanel, showJob, toast } = useUI()
  const [tab, setTab] = useState('jobs')
  const c = customerById[id]
  if (!c) return <Drawer level={level} title="Customer not found" onClose={onClose}><Empty>This customer was deleted.</Empty></Drawer>

  const mine = jobs.filter(j => j.customer_id === id)
  const open = mine.filter(j => j.status === 'open')
  const inv = mine.filter(j => j.status === 'invoiced')
  const billed = inv.reduce((s, j) => s + (j.customer_total || 0), 0)
  const cost = inv.reduce((s, j) => s + (j.vendor_total || 0), 0)
  const myParts = parts.filter(p => p.customer_id === id)

  const remove = async () => {
    if (!confirm(`Delete customer "${c.name}"? Their ${mine.length} job(s) and ${myParts.length} part(s) are kept, with no customer.`)) return
    try { await api.deleteCustomer(id); await reload(); toast('Customer deleted'); onClose() }
    catch (e) { toast('Could not delete customer: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} wide title={c.name} subtitle={`Customer since ${dateFmt(c.created_at)}`} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={remove}><Icon name="trash" size={16} /> Delete</button>
        <div className="spacer" />
        <button className="btn secondary" onClick={() => openPanel({ type: 'customer-form', id })}><Icon name="edit" size={16} /> Edit</button>
        <button className="btn secondary" onClick={() => openPanel({ type: 'part-form', customerId: id })}>New part</button>
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form', presetCustomer: id })}>New job</button>
      </>}>
      <div className="stats four flush">
        <Stat k="Open jobs" v={open.length} s={money0(open.reduce((s, j) => s + (j.customer_total || 0), 0)) + ' to bill'} />
        <Stat k="Invoiced" v={money0(billed)} s={`${inv.length} jobs`} />
        <Stat k="Margin (invoiced)" v={money0(billed - cost)} color="var(--green-d)" s={pct(billed - cost, billed) + '%'} />
        <Stat k="Parts on file" v={myParts.length} />
      </div>
      {c.notes && <div className="info flush"><div className="full"><div className="k">Notes</div><div className="v note">{c.notes}</div></div></div>}
      <div className="tabs flush">
        <div className={'tab' + (tab === 'jobs' ? ' active' : '')} onClick={() => setTab('jobs')}>Jobs ({mine.length})</div>
        <div className={'tab' + (tab === 'parts' ? ' active' : '')} onClick={() => setTab('parts')}>Parts ({myParts.length})</div>
      </div>
      <div className="tabbody flush">
        {tab === 'jobs' && <JobTable jobs={mine} onOpen={showJob} />}
        {tab === 'parts' && (
          <table className="grid">
            <thead><tr><th>Part #</th><th>Description</th><th>Finish</th><th className="num">Times run</th><th>Last run</th></tr></thead>
            <tbody>
              {myParts.map(p => {
                const pl = lines.filter(l => l.part_id === p.id)
                const lastJob = pl.map(l => jobs.find(j => j.id === l.job_id)).filter(Boolean).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
                return (
                  <tr key={p.id} className="click" onClick={() => openPanel({ type: 'part', id: p.id })}>
                    <td className="link">{p.part_number}</td><td>{p.description}</td><td>{p.finish}</td>
                    <td className="num">{new Set(pl.map(l => l.job_id)).size}</td><td>{lastJob ? dateFmt(lastJob.created_at) : '—'}</td>
                  </tr>
                )
              })}
              {!myParts.length && <tr><td colSpan="5"><Empty>No parts for this customer yet.</Empty></td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </Drawer>
  )
}

/* Partner (vendor): jobs they're on and what's owed */
export function VendorPanel({ id, level, onClose }) {
  const { vendorById, jobById, lines, partById, reload } = useData()
  const { openPanel, showJob, toast } = useUI()
  const v = vendorById[id]
  if (!v) return <Drawer level={level} title="Partner not found" onClose={onClose}><Empty>This partner was deleted.</Empty></Drawer>

  const mine = lines.filter(l => l.vid === id && jobById[l.job_id])
  const byJob = {}
  mine.forEach(l => {
    const j = jobById[l.job_id]
    byJob[j.id] ??= { job: j, cost: 0, parts: [] }
    byJob[j.id].cost += l.quantity * (l.vendor_price || 0)
    byJob[j.id].parts.push(partById[l.part_id]?.part_number)
  })
  const rows = Object.values(byJob).sort((a, b) => new Date(b.job.created_at) - new Date(a.job.created_at))
  const openRows = rows.filter(r => r.job.status === 'open')
  const owedOpen = openRows.reduce((s, r) => s + r.cost, 0)
  const allCost = rows.reduce((s, r) => s + r.cost, 0)

  const remove = async () => {
    if (!confirm(`Delete partner "${v.name}"? Jobs and part lines are kept, with no partner.`)) return
    try { await api.deleteVendor(id); await reload(); toast('Partner deleted'); onClose() }
    catch (e) { toast('Could not delete partner: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} wide title={v.name} subtitle={`Partner since ${dateFmt(v.created_at)}`} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={remove}><Icon name="trash" size={16} /> Delete</button>
        <div className="spacer" />
        <button className="btn primary" onClick={() => openPanel({ type: 'vendor-form', id })}><Icon name="edit" size={16} /> Edit</button>
      </>}>
      <div className="stats four flush">
        <Stat k="Open jobs" v={openRows.length} />
        <Stat k="Cost on open jobs" v={money0(owedOpen)} />
        <Stat k="All jobs" v={rows.length} />
        <Stat k="Total partner cost" v={money0(allCost)} />
      </div>
      {v.notes && <div className="info flush"><div className="full"><div className="k">Notes</div><div className="v note">{v.notes}</div></div></div>}
      <div className="tabbody flush">
        <table className="grid">
          <thead><tr><th>Job</th><th>Status</th><th>Date</th><th>Parts</th><th className="num">Partner cost</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.job.id} className="click" onClick={() => showJob(r.job.id)}>
                <td className="link">{r.job.job_number}</td><td><Pill status={r.job.status} /></td><td>{dateFmt(r.job.created_at)}</td>
                <td>{[...new Set(r.parts)].filter(Boolean).join(', ')}</td><td className="num">{money(r.cost)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="5"><Empty>No part lines with this partner yet.</Empty></td></tr>}
          </tbody>
        </table>
      </div>
    </Drawer>
  )
}

export function JobTable({ jobs, onOpen }) {
  const { customerById } = useData()
  return (
    <table className="grid">
      <thead><tr><th>Job</th><th>Date</th><th>Customer</th><th>PO</th><th>Status</th><th className="num">Customer</th><th className="num">Partner</th><th className="num">Margin</th></tr></thead>
      <tbody>
        {jobs.map(j => {
          const m = (j.customer_total || 0) - (j.vendor_total || 0)
          return (
            <tr key={j.id} className="click" onClick={() => onOpen(j.id)}>
              <td className="link">{j.job_number}</td><td>{dateFmt(j.created_at)}</td><td>{customerById[j.customer_id]?.name || '—'}</td><td>{j.customer_po || '—'}</td>
              <td><Pill status={j.status} /></td><td className="num">{money(j.customer_total)}</td><td className="num">{money(j.vendor_total)}</td>
              <td className="num" style={{ color: m < 0 ? 'var(--red)' : undefined }}>{money(m)} <span className="muted small">{pct(m, j.customer_total)}%</span></td>
            </tr>
          )
        })}
        {!jobs.length && <tr><td colSpan="8"><Empty>No jobs.</Empty></td></tr>}
      </tbody>
    </table>
  )
}

/* Simple name + notes form, used for customers and partners */
function NameForm({ kind, id, level, onClose, onSaved }) {
  const isCust = kind === 'customer'
  const data = useData()
  const rec = id ? (isCust ? data.customerById : data.vendorById)[id] : null
  const list = isCust ? data.customers : data.vendors
  const { toast } = useUI()
  const [name, setName] = useState(rec?.name ?? '')
  const [notes, setNotes] = useState(rec?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const dupe = list.some(x => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase())
  const label = isCust ? 'customer' : 'partner'

  const save = async () => {
    setSaving(true)
    try {
      const saved = await (isCust ? api.saveCustomer : api.saveVendor)(id, { name, notes })
      await data.reload()
      toast(`${saved.name} saved`)
      onClose()
      onSaved?.(saved)
    } catch (e) {
      toast(`Could not save ${label}: ` + e.message, 'error')
      setSaving(false)
    }
  }

  return (
    <Drawer level={level} title={id ? `Edit ${label}` : `New ${label}`} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={!name.trim() || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="formgrid">
        <Field label="Name" required full hint={dupe ? `There’s already a ${label} with this name.` : null}><input value={name} onChange={e => setName(e.target.value)} autoFocus /></Field>
        <Field label="Notes" full><textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder={isCust ? 'Contact, address, billing notes…' : 'Turnaround, minimums, what they do…'} /></Field>
      </div>
    </Drawer>
  )
}

export const CustomerForm = props => <NameForm kind="customer" {...props} />
export const VendorForm = props => <NameForm kind="vendor" {...props} />
