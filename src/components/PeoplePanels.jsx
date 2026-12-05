import { partNo } from '../lib/partno'
import { useState } from 'react'
import { api, useData } from '../lib/data'
import { vendAmt } from '../lib/calc'
import { dateFmt, money, money0, pct } from '../lib/format'
import { addressLines, Drawer, Empty, Field, HotTag, Icon, Pill, Stat, Thumb, useUI } from './ui'

export const emailsOf = r => {
  const list = (Array.isArray(r.emails) ? r.emails : []).filter(e => e?.email)
  return list.length ? list : r.email ? [{ email: r.email, label: '' }] : []
}

function ContactBlock({ r }) {
  const addr = addressLines(r)
  const any = r.contact_name || r.phone || r.email || addr.length || r.notes
  if (!any) return null
  return (
    <div className="info flush">
      <div><div className="k">Contact</div><div className="v">{r.contact_name || '—'}</div></div>
      <div><div className="k">Phone</div><div className="v">{r.phone ? <a className="link" href={'tel:' + r.phone}>{r.phone}</a> : '—'}</div></div>
      <div className="full"><div className="k">Email</div><div className="v">{emailsOf(r).length
        ? emailsOf(r).map((e, i) => <div key={i}><a className="link" href={'mailto:' + e.email}>{e.email}</a>{e.label ? <span className="muted small"> · {e.label}</span> : null}{i === 0 && emailsOf(r).length > 1 ? <span className="muted small"> · prints</span> : null}</div>)
        : '—'}</div></div>
      <div className="full"><div className="k">Address</div><div className="v">{addr.length ? addr.join(', ') : '—'}</div></div>
      {r.notes && <div className="full"><div className="k">Notes</div><div className="v note">{r.notes}</div></div>}
    </div>
  )
}

/* Customer: contact info, their jobs, their parts */
export function CustomerPanel({ id, level, onClose }) {
  const { customerById, jobs, parts, lines, mainPhotoByPart, reload } = useData()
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
      <ContactBlock r={c} />
      <div className="tabs flush">
        <div className={'tab' + (tab === 'jobs' ? ' active' : '')} onClick={() => setTab('jobs')}>Jobs ({mine.length})</div>
        <div className={'tab' + (tab === 'parts' ? ' active' : '')} onClick={() => setTab('parts')}>Parts ({myParts.length})</div>
      </div>
      <div className="tabbody flush">
        {tab === 'jobs' && <JobTable jobs={mine} onOpen={showJob} />}
        {tab === 'parts' && (
          <table className="grid">
            <thead><tr><th>Part #</th><th>Finish</th><th className="num">Price each</th><th className="num">Times run</th><th>Last run</th></tr></thead>
            <tbody>
              {myParts.map(p => {
                const pl = lines.filter(l => l.part_id === p.id)
                const lastJob = pl.map(l => jobs.find(j => j.id === l.job_id)).filter(Boolean).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
                return (
                  <tr key={p.id} className="click" onClick={() => openPanel({ type: 'part', id: p.id })}>
                    <td><span className="partcell"><Thumb photo={mainPhotoByPart[p.id]} size={30} /><span className="link">{partNo(p)}</span></span></td>
                    <td>{p.finish || '—'}</td><td className="num cc">{p.customer_price != null ? money(p.customer_price) : '—'}</td>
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

/* Vendor: contact info, jobs they're on, what's owed, POs sent */
export function VendorPanel({ id, level, onClose }) {
  const { vendorById, jobById, lines, pos, partById, reload } = useData()
  const { openPanel, showJob, toast } = useUI()
  const [tab, setTab] = useState('jobs')
  const v = vendorById[id]
  if (!v) return <Drawer level={level} title="Vendor not found" onClose={onClose}><Empty>This vendor was deleted.</Empty></Drawer>

  const byJob = {}
  const add = (jobId) => (byJob[jobId] ??= { job: jobById[jobId], cost: 0, parts: [] })
  lines.filter(l => l.vid === id && jobById[l.job_id]).forEach(l => { const r = add(l.job_id); r.cost += vendAmt(l); r.parts.push(partNo(partById[l.part_id])) })
  const rows = Object.values(byJob).sort((a, b) => new Date(b.job.created_at) - new Date(a.job.created_at))
  const openRows = rows.filter(r => r.job.status === 'open')
  const myPos = pos.filter(p => p.vendor_id === id).sort((a, b) => b.po_number - a.po_number)
  const waiting = lines.filter(l => l.vid === id && !l.vendor_po_id && jobById[l.job_id]?.status === 'open')

  const remove = async () => {
    if (!confirm(`Delete vendor "${v.name}"? Jobs and part lines are kept, with no vendor.`)) return
    try { await api.deleteVendor(id); await reload(); toast('Vendor deleted'); onClose() }
    catch (e) { toast('Could not delete vendor: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} wide title={v.name} subtitle={`Vendor since ${dateFmt(v.created_at)}`} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={remove}><Icon name="trash" size={16} /> Delete</button>
        <div className="spacer" />
        <button className={'btn secondary' + (v.starred ? ' staron' : '')} onClick={async () => { try { await api.starVendor(id, !v.starred); await reload(); toast(v.starred ? 'Off the calendar' : 'On the calendar') } catch (e) { toast('Could not save: ' + e.message, 'error') } }} title="Starred vendors get a column on the calendar">{v.starred ? '★ Starred' : '☆ Star'}</button>
        <button className="btn secondary" onClick={() => openPanel({ type: 'vendor-form', id })}><Icon name="edit" size={16} /> Edit</button>
        <button className="btn primary" onClick={() => openPanel({ type: 'vendor-po', vendorId: id })}><Icon name="file" size={16} /> Create PO{waiting.length ? ` (${waiting.length} waiting)` : ''}</button>
      </>}>
      <div className="stats four flush">
        <Stat k="Open jobs" v={openRows.length} />
        <Stat k="Cost on open jobs" v={money0(openRows.reduce((s, r) => s + r.cost, 0))} />
        <Stat k="Not on a PO yet" v={waiting.length} s={waiting.length ? `from ${new Set(waiting.map(l => l.job_id)).size} job(s)` : 'All sent'} />
        <Stat k="POs" v={myPos.filter(p => p.status !== 'void').length} />
      </div>
      <ContactBlock r={v} />
      <div className="tabs flush">
        <div className={'tab' + (tab === 'jobs' ? ' active' : '')} onClick={() => setTab('jobs')}>Jobs ({rows.length})</div>
        <div className={'tab' + (tab === 'pos' ? ' active' : '')} onClick={() => setTab('pos')}>POs ({myPos.length})</div>
      </div>
      <div className="tabbody flush">
        {tab === 'jobs' && (
          <table className="grid">
            <thead><tr><th>Job</th><th>Status</th><th>Date</th><th>Parts</th><th className="num">Vendor cost</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.job.id} className="click" onClick={() => showJob(r.job.id)}>
                  <td className="link">{r.job.job_number}</td><td><Pill status={r.job.status} /></td><td>{dateFmt(r.job.created_at)}</td>
                  <td>{[...new Set(r.parts)].filter(Boolean).join(', ')}</td><td className="num vc">{money(r.cost)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="5"><Empty>No work with this vendor yet.</Empty></td></tr>}
            </tbody>
          </table>
        )}
        {tab === 'pos' && (
          <table className="grid">
            <thead><tr><th>PO #</th><th>Date</th><th>Jobs</th><th>Status</th><th className="num">Total</th></tr></thead>
            <tbody>
              {myPos.map(p => (
                <tr key={p.id} className="click" onClick={() => openPanel({ type: 'vendor-po', poId: p.id })}>
                  <td className="link">{p.po_number}</td><td>{dateFmt(p.created_at)}</td>
                  <td>{[...new Set(lines.filter(l => l.vendor_po_id === p.id).map(l => jobById[l.job_id]?.job_number))].filter(Boolean).join(', ') || jobById[p.job_id]?.job_number || '—'}</td>
                  <td>{p.status === 'void' ? <span className="voidtag">VOID</span> : 'Open'}</td><td className="num vc">{money(p.total)}</td>
                </tr>
              ))}
              {!myPos.length && <tr><td colSpan="5"><Empty>No POs for this vendor yet.</Empty></td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </Drawer>
  )
}

export function JobTable({ jobs, onOpen }) {
  const { customerById, hotJobs } = useData()
  return (
    <table className="grid">
      <thead><tr><th>Job</th><th>Date</th><th>Customer</th><th>PO</th><th>Status</th><th className="num">Cust Total</th><th className="num">Vendor Total</th><th className="num">Margin</th></tr></thead>
      <tbody>
        {jobs.map(j => {
          const m = (j.customer_total || 0) - (j.vendor_total || 0)
          return (
            <tr key={j.id} className="click" onClick={() => onOpen(j.id)}>
              <td className="link">{j.job_number} {hotJobs.has(j.id) && j.status === 'open' && <HotTag />}</td><td>{dateFmt(j.created_at)}</td><td>{customerById[j.customer_id]?.name || '—'}</td><td>{j.customer_po || '—'}</td>
              <td><Pill status={j.status} /></td><td className="num cc">{money(j.customer_total)}</td><td className="num vc">{money(j.vendor_total)}</td>
              <td className="num mc">{money(m)} <span className="muted small">{pct(m, j.customer_total)}%</span></td>
            </tr>
          )
        })}
        {!jobs.length && <tr><td colSpan="8"><Empty>No jobs.</Empty></td></tr>}
      </tbody>
    </table>
  )
}

/* Name, contact, address and notes form, used for customers and vendors */
function ContactForm({ kind, id, level, onClose, onSaved }) {
  const isCust = kind === 'customer'
  const data = useData()
  const rec = id ? (isCust ? data.customerById : data.vendorById)[id] : null
  const list = isCust ? data.customers : data.vendors
  const { toast } = useUI()
  const keys = ['name', 'contact_name', 'phone', 'address', 'city', 'state', 'zip', 'notes']
  const [f, setF] = useState(Object.fromEntries(keys.map(k => [k, rec?.[k] ?? ''])))
  const [terms, setTerms] = useState(String(rec?.terms_days ?? 30))
  const [starred, setStarred] = useState(rec ? !!rec.starred : true)
  const [emails, setEmails] = useState(() => { const l = rec ? emailsOf(rec).map(e => ({ email: e.email, label: e.label || '' })) : []; return l.length ? l : [{ email: '', label: '' }] })
  const setEmail = (i, k) => e => setEmails(es => es.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))
  const moveEmail = i => setEmails(es => { const n = [...es]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n })
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const dupe = list.some(x => x.id !== id && x.name.trim().toLowerCase() === f.name.trim().toLowerCase())
  const label = isCust ? 'customer' : 'vendor'

  const save = async () => {
    setSaving(true)
    try {
      const list = emails.map(e => ({ email: e.email.trim(), label: e.label.trim() })).filter(e => e.email)
      const saved = await (isCust ? api.saveCustomer : api.saveVendor)(id, { ...f, emails: list, email: list[0]?.email || null, ...(isCust ? { terms_days: Number(terms) } : { starred }) })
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
        <button className="btn primary" disabled={!f.name.trim() || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="formgrid">
        <Field label={isCust ? 'Company name' : 'Vendor name'} required full hint={dupe ? `There’s already a ${label} with this name.` : null}><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Contact name"><input value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Emails" full hint="The first email prints on paperwork. Use ↑ to move one to the top.">
          {emails.map((e, i) => (
            <div key={i} className="emailrow">
              <input type="email" aria-label={`Email ${i + 1}`} value={e.email} onChange={setEmail(i, 'email')} placeholder="name@company.com" />
              <input aria-label={`Email ${i + 1} label`} value={e.label} onChange={setEmail(i, 'label')} placeholder="Label, e.g. Billing" />
              {i > 0 ? <button type="button" className="iconbtn" title="Move up (the top email prints)" onClick={() => moveEmail(i)}>↑</button> : <span className="emailmain">Prints</span>}
              <button type="button" className="iconbtn" title="Remove email" onClick={() => setEmails(es => (es.length > 1 ? es.filter((_, j) => j !== i) : [{ email: '', label: '' }]))}><Icon name="trash" size={15} /></button>
            </div>
          ))}
          <button type="button" className="btn ghost small" style={{ paddingLeft: 0 }} onClick={() => setEmails(es => [...es, { email: '', label: '' }])}><Icon name="plus" size={14} /> Add email</button>
        </Field>
        <Field label="Street address" full><input value={f.address} onChange={set('address')} /></Field>
        <Field label="City"><input value={f.city} onChange={set('city')} /></Field>
        <div className="formgrid" style={{ gap: 12 }}>
          <Field label="State"><input value={f.state} onChange={set('state')} maxLength={20} /></Field>
          <Field label="ZIP"><input value={f.zip} onChange={set('zip')} inputMode="numeric" /></Field>
        </div>
        {!isCust && (
          <Field label="Calendar" hint="Starred vendors get a column on the calendar and are listed first when picking a vendor.">
            <label className="check"><input type="checkbox" checked={starred} onChange={e => setStarred(e.target.checked)} /> ★ Starred (show on the calendar)</label>
          </Field>
        )}
        {isCust && (
          <Field label="Payment terms" hint="Sets the due date on invoices.">
            <select value={terms} onChange={e => setTerms(e.target.value)}>
              <option value="0">Due on receipt</option>
              {[15, 30, 45, 60, 90].map(n => <option key={n} value={n}>Net {n}</option>)}
            </select>
          </Field>
        )}
        <Field label="Notes" full><textarea value={f.notes} onChange={set('notes')} placeholder={isCust ? 'Billing notes, receiving hours…' : 'Turnaround, minimums, what they do…'} /></Field>
      </div>
      <p className="muted small">{isCust ? 'This address prints on invoices and packing lists.' : 'This address and contact print on vendor POs.'}</p>
    </Drawer>
  )
}

export const CustomerForm = props => <ContactForm kind="customer" {...props} />
export const VendorForm = props => <ContactForm kind="vendor" {...props} />
