import { partNo } from '../lib/partno'
import { UsersCard } from './Login'
import { DEFAULT_INVOICE_MESSAGE, DEFAULT_PO_MESSAGE } from './EmailWindow'
import { supabase } from '../supabase'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, matches, money, money0, monthKey, monthLabel, pct, unit } from '../lib/format'
import { partHistory, partStats } from '../lib/history'
import { Empty, Field, HelpButton, HotTag, Icon, Stat, Thumb, useUI } from './ui'
import { stageLook } from '../lib/board'
import { JobTable } from './PeoplePanels'

/* vendor cost per vendor across a set of jobs (lot charges are included through each line's share) */
function vendorCosts(jobIds, lines) {
  const out = {}
  lines.filter(l => jobIds.has(l.job_id) && l.vid).forEach(l => { out[l.vid] = (out[l.vid] || 0) + vendAmt(l) })
  return out
}

/* ---------------- Dashboard ---------------- */
export function Dashboard() {
  const { jobs, vendorById, lines, customerById, hotJobs } = useData()
  const { openPanel, showJob } = useUI()
  const open = jobs.filter(j => j.status === 'open')
  const openVal = open.reduce((s, j) => s + (j.customer_total || 0), 0)
  const openCost = open.reduce((s, j) => s + (j.vendor_total || 0), 0)
  const hot = open.filter(j => hotJobs.has(j.id))
  const thisMonth = monthKey(new Date())
  const mtd = jobs.filter(j => monthKey(j.created_at) === thisMonth)
  const mtdVal = mtd.reduce((s, j) => s + (j.customer_total || 0), 0)
  const mtdMargin = mtdVal - mtd.reduce((s, j) => s + (j.vendor_total || 0), 0)
  const costs = vendorCosts(new Set(open.map(j => j.id)), lines)
  const byVendor = Object.entries(costs).map(([id, val]) => ({ v: vendorById[id], val })).filter(x => x.v && x.val > 0).sort((a, b) => b.val - a.val)
  const maxP = Math.max(...byVendor.map(p => p.val), 1)
  const hour = new Date().getHours()
  const sorted = [...hot, ...open.filter(j => !hotJobs.has(j.id))]

  return (
    <>
      <div className="pagehead">
        <h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}</h1><div className="spacer" />
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form' })}><Icon name="plus" size={16} /> New job</button>
      </div>
      <div className="kpis">
        <div className="card"><Stat k="Open jobs" v={open.length} s={money0(openVal) + ' to bill'} /></div>
        <div className={'card' + (hot.length ? ' hotcard' : '')}><Stat k="HOT jobs" v={hot.length} s={hot.length ? hot.map(j => j.job_number).join(', ') : 'Nothing rushed'} /></div>
        <div className="card"><Stat k="Vendor cost (open)" v={money0(openCost)} s={`across ${byVendor.length} vendors`} /></div>
        <div className="card"><Stat k="This month" v={money0(mtdVal)} s={`${mtd.length} jobs · ${pct(mtdMargin, mtdVal)}% margin`} /></div>
      </div>
      <div className="two">
        <div className="card">
          <div className="cardhead">Open jobs <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>HOT first</span></div>
          <div className="tablewrap">
            <table className="grid">
              <thead><tr><th>Job #</th><th>Customer</th><th>PO</th><th>Created</th><th className="num">Customer total</th></tr></thead>
              <tbody>
                {sorted.slice(0, 15).map(j => (
                  <tr key={j.id} className="click" onClick={() => showJob(j.id)}>
                    <td className="link">{j.job_number} {hotJobs.has(j.id) && <HotTag />}</td><td>{customerById[j.customer_id]?.name || '—'}</td><td>{j.customer_po || '—'}</td><td>{dateFmt(j.created_at)}</td><td className="num">{money(j.customer_total)}</td>
                  </tr>
                ))}
                {!open.length && <tr><td colSpan="5"><Empty>No open jobs.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="cardhead">Open work by vendor</div>
          <div style={{ padding: '8px 0 14px' }}>
            {byVendor.map(p => (
              <div className="hbar click" key={p.v.id} onClick={() => openPanel({ type: 'vendor', id: p.v.id })}>
                <div className="row"><span>{p.v.name}</span><b>{money0(p.val)}</b></div>
                <div className="track"><div className="fill" style={{ width: (p.val / maxP) * 100 + '%' }} /></div>
              </div>
            ))}
            {!byVendor.length && <Empty>No vendor work on open jobs.</Empty>}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------------- Parts ---------------- */
const Range = ({ r, c = '' }) => (r ? <><td className={'num ' + c}>{unit(r.last)}</td><td className={'num lowhigh ' + c}>{unit(r.low)}</td><td className={'num lowhigh ' + c}>{unit(r.high)}</td></> : <><td className="num">—</td><td className="num lowhigh">—</td><td className="num lowhigh">—</td></>)

export function PartsPage() {
  const data = useData()
  const { parts, customers, customerById, vendorById, mainPhotoByPart } = data
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  const [cust, setCust] = useState('')
  const rows = parts
    .filter(p => (!cust || p.customer_id === cust) && matches(q, p.part_number, p.rev, p.finish, p.notes, customerById[p.customer_id]?.name))
    .map(p => {
      const h = partHistory(p.id, data)
      return { p, h, s: partStats(h) }
    })
  return (
    <>
      <div className="pagehead"><h1>Parts</h1><div className="spacer" /><HelpButton title="Parts help"><p>• Each part belongs to a customer. Click a part to see its photos, notes, prices and full history.</p><p>• Prices on a part only change when you edit the part.</p><p>• Low, last and high show what this part has been billed and cost before.</p></HelpButton><button className="btn primary" onClick={() => openPanel({ type: 'part-form', customerId: cust || undefined })}><Icon name="plus" size={16} /> New part</button></div>
      <div className="card">
        <div className="listtools">
          <select value={cust} onChange={e => setCust(e.target.value)}>
            <option value="">All customers</option>
            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input placeholder="Search part #, finish, notes" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="tablewrap">
          <table className="grid partsgrid">
            <thead>
              <tr className="grouphead"><th colSpan="4"></th><th colSpan="3" className="gh">Cust Price each</th><th colSpan="3" className="gh">Vendor Cost each</th><th colSpan="2"></th></tr>
              <tr><th>Part #</th><th>Customer</th><th>Finish spec</th><th>Main vendor</th><th className="num">Last</th><th className="num">Low</th><th className="num">High</th><th className="num">Last</th><th className="num">Low</th><th className="num">High</th><th className="num">Runs</th><th>Last run</th></tr>
            </thead>
            <tbody>
              {rows.map(({ p, h, s }) => (
                <tr key={p.id} className="click" onClick={() => openPanel({ type: 'part', id: p.id })}>
                  <td><span className="partcell"><Thumb photo={mainPhotoByPart[p.id]} size={34} /><span className="link">{partNo(p)}</span></span></td>
                  <td>{customerById[p.customer_id]?.name || '—'}</td><td>{p.finish || '—'}</td><td>{vendorById[p.usual_partner_id]?.name || '—'}</td>
                  <Range r={s.price} c="cc" />
                  <Range r={s.cost1} c="vc" />
                  <td className="num">{s.jobs}</td>
                  <td>{h[0] ? dateFmt(h[0].job.created_at) : '—'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="12"><Empty>No parts match.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>Last, low and high come from job history (per-piece prices only; lot charges are left out).</p>
    </>
  )
}

/* ---------------- Customers / Vendors lists ---------------- */
export function CustomersPage() {
  const { customers, jobs, parts } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  return (
    <>
      <div className="pagehead"><h1>Customers</h1><div className="spacer" /><HelpButton title="Customers help"><p>• Click a customer to see their jobs and parts.</p><p>• A customer can have several emails. The first one in the list prints on paperwork.</p></HelpButton><button className="btn primary" onClick={() => openPanel({ type: 'customer-form' })}><Icon name="plus" size={16} /> New customer</button></div>
      <div className="card">
        <div className="listtools"><input placeholder="Search customers" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>Customer</th><th>Contact</th><th>Phone</th><th className="num">Open jobs</th><th className="num">Open value</th><th className="num">Invoiced (all time)</th><th className="num">Parts</th><th>Last job</th></tr></thead>
            <tbody>
              {customers.filter(c => matches(q, c.name, c.contact_name, c.notes, c.city)).map(c => {
                const mine = jobs.filter(j => j.customer_id === c.id)
                const op = mine.filter(j => j.status === 'open')
                return (
                  <tr key={c.id} className="click" onClick={() => openPanel({ type: 'customer', id: c.id })}>
                    <td className="link">{c.name}</td><td>{c.contact_name || '—'}</td><td>{c.phone || '—'}</td><td className="num">{op.length}</td>
                    <td className="num cc">{money(op.reduce((s, j) => s + (j.customer_total || 0), 0))}</td>
                    <td className="num cc">{money(mine.filter(j => j.status === 'invoiced').reduce((s, j) => s + (j.customer_total || 0), 0))}</td>
                    <td className="num">{parts.filter(p => p.customer_id === c.id).length}</td>
                    <td>{mine[0] ? dateFmt(mine[0].created_at) : '—'}</td>
                  </tr>
                )
              })}
              {!customers.length && <tr><td colSpan="8"><Empty>No customers yet.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export function VendorsPage() {
  const { vendors, lines, jobs, reload } = useData()
  const { openPanel, toast } = useUI()
  const [q, setQ] = useState('')
  const [onlyStarred, setOnlyStarred] = useState(false)
  const star = async v => {
    try { await api.starVendor(v.id, !v.starred); await reload(); toast(v.starred ? `${v.name} is off the calendar` : `${v.name} is on the calendar`) }
    catch (e) { toast('Could not save: ' + e.message, 'error') }
  }
  const openIds = new Set(jobs.filter(j => j.status === 'open').map(j => j.id))
  const costs = vendorCosts(openIds, lines)
  return (
    <>
      <div className="pagehead"><h1>Vendors</h1><div className="spacer" /><HelpButton title="Vendors help"><p>• Click a vendor to see the parts waiting for them and their POs.</p><p>• Create PO lets you pick lines from several jobs, even different customers, onto one PO.</p><p>• A vendor can have several emails. The first one in the list prints on the PO.</p><p>• <b>★ Star</b> the vendors you use: only starred vendors get a column on the calendar, and they’re listed first when you pick a vendor anywhere in the app. Other vendors still show on the calendar while they have work there.</p></HelpButton><button className="btn primary" onClick={() => openPanel({ type: 'vendor-form' })}><Icon name="plus" size={16} /> New vendor</button></div>
      <div className="card">
        <div className="listtools"><input placeholder="Search vendors" value={q} onChange={e => setQ(e.target.value)} /><label className="check"><input type="checkbox" checked={onlyStarred} onChange={e => setOnlyStarred(e.target.checked)} /> Starred only</label></div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th style={{ width: 44 }} title="Starred vendors get a column on the calendar">★</th><th>Vendor</th><th>Contact</th><th>Phone</th><th>Notes</th><th className="num">Open jobs</th><th className="num">Lines not on a PO</th><th className="num">Cost on open jobs</th></tr></thead>
            <tbody>
              {vendors.filter(v => (!onlyStarred || v.starred) && matches(q, v.name, v.contact_name, v.notes, v.city)).map(v => {
                const openJobs = new Set(lines.filter(l => l.vid === v.id && openIds.has(l.job_id)).map(l => l.job_id))
                return (
                  <tr key={v.id} className="click" onClick={() => openPanel({ type: 'vendor', id: v.id })}>
                    <td><button className={'starbtn' + (v.starred ? ' on' : '')} title={v.starred ? 'On the calendar. Click to remove.' : 'Not on the calendar. Click to star.'} aria-label={v.starred ? `Unstar ${v.name}` : `Star ${v.name}`} onClick={e => { e.stopPropagation(); star(v) }}>{v.starred ? '★' : '☆'}</button></td>
                    <td className="link">{v.name}</td><td>{v.contact_name || '—'}</td><td>{v.phone || '—'}</td><td className="muted clip">{v.notes}</td>
                    <td className="num">{openJobs.size}</td><td className="num">{lines.filter(l => l.vid === v.id && openIds.has(l.job_id) && !l.vendor_po_id).length || '—'}</td><td className="num">{money(costs[v.id] || 0)}</td>
                  </tr>
                )
              })}
              {!vendors.length && <tr><td colSpan="8"><Empty>No vendors yet.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

/* ---------------- Profit ---------------- */
export function ProfitPage() {
  const { jobs, lines, customerById, vendorById, jobById } = useData()
  const { showJob } = useUI()
  const years = [...new Set(jobs.map(j => new Date(j.created_at).getFullYear()))].sort((a, b) => b - a)
  const [year, setYear] = useState(String(years[0] || new Date().getFullYear()))
  const [status, setStatus] = useState('all')
  const [by, setBy] = useState('month')
  const [openKey, setOpenKey] = useState(null)

  const scoped = jobs.filter(j => (year === 'all' || new Date(j.created_at).getFullYear() === Number(year)) && (status === 'all' || j.status === status))
  const scopedIds = new Set(scoped.map(j => j.id))

  const groups = useMemo(() => {
    const g = {}
    const add = (key, label, rev, cost, jobId) => {
      g[key] ??= { key, label, rev: 0, cost: 0, jobIds: new Set() }
      g[key].rev += rev; g[key].cost += cost; g[key].jobIds.add(jobId)
    }
    if (by === 'vendor') {
      lines.filter(l => scopedIds.has(l.job_id)).forEach(l =>
        add(l.vid || 'none', vendorById[l.vid]?.name || 'No vendor', custAmt(l), vendAmt(l), l.job_id))
    } else {
      scoped.forEach(j => {
        const key = by === 'month' ? monthKey(j.created_at) : j.customer_id || 'none'
        const label = by === 'month' ? monthLabel(key) : customerById[j.customer_id]?.name || 'No customer'
        add(key, label, j.customer_total || 0, j.vendor_total || 0, j.id)
      })
    }
    const arr = Object.values(g)
    return by === 'month' ? arr.sort((a, b) => b.key.localeCompare(a.key)) : arr.sort((a, b) => (b.rev - b.cost) - (a.rev - a.cost))
  }, [by, scoped, lines]) // eslint-disable-line react-hooks/exhaustive-deps

  const rev = groups.reduce((s, x) => s + x.rev, 0)
  const cost = groups.reduce((s, x) => s + x.cost, 0)
  const sel = groups.find(x => x.key === openKey)
  const selJobs = sel ? [...sel.jobIds].map(id => jobById[id]).filter(Boolean).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) : []
  const maxRev = Math.max(...groups.map(g => g.rev), 1)

  return (
    <>
      <div className="pagehead">
        <h1>Profit</h1><div className="spacer" /><HelpButton title="Profit help"><p>• Pick a year and which jobs to count. Click a month or customer to see the jobs behind the numbers.</p><p>• Vendor cost includes each job's share of any lot charge.</p></HelpButton>
        <select className="ctl" value={year} onChange={e => { setYear(e.target.value); setOpenKey(null) }}>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
          <option value="all">All time</option>
        </select>
        <select className="ctl" value={status} onChange={e => { setStatus(e.target.value); setOpenKey(null) }}>
          <option value="all">All jobs</option><option value="invoiced">Invoiced only</option><option value="open">Open only</option>
        </select>
      </div>
      <div className="kpis">
        <div className="card"><Stat k="Cust Total" color="var(--cust)" v={money0(rev)} s={`${scoped.length} jobs`} /></div>
        <div className="card"><Stat k="Vendor Total" color="var(--vend)" v={money0(cost)} /></div>
        <div className="card"><Stat k="Profit" v={money0(rev - cost)} color="var(--marg)" /></div>
        <div className="card"><Stat k="Margin" v={pct(rev - cost, rev) + '%'} /></div>
      </div>
      <div className="card">
        <div className="tabs">
          {[['month', 'By month'], ['customer', 'By customer'], ['vendor', 'By vendor']].map(([k, l]) => (
            <div key={k} className={'tab' + (by === k ? ' active' : '')} onClick={() => { setBy(k); setOpenKey(null) }}>{l}</div>
          ))}
        </div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>{by === 'month' ? 'Month' : by === 'customer' ? 'Customer' : 'Vendor'}</th><th className="num">Jobs</th><th className="num">Cust Total</th><th className="num">Vendor Total</th><th className="num">Profit</th><th className="num">Margin</th><th style={{ width: '22%' }}></th></tr></thead>
            <tbody>
              {groups.map(x => {
                const p = x.rev - x.cost
                return (
                  <tr key={x.key} className={'click' + (openKey === x.key ? ' selrow' : '')} onClick={() => setOpenKey(openKey === x.key ? null : x.key)}>
                    <td className="link">{x.label}</td><td className="num">{x.jobIds.size}</td><td className="num cc">{money(x.rev)}</td><td className="num vc">{money(x.cost)}</td>
                    <td className="num mc" style={{ fontWeight: 600 }}>{money(p)}</td><td className="num">{pct(p, x.rev)}%</td>
                    <td><div className="minibar"><div style={{ width: (x.rev / maxRev) * 100 + '%' }}><div style={{ width: Math.max(0, pct(p, x.rev)) + '%' }} /></div></div></td>
                  </tr>
                )
              })}
              {!groups.length && <tr><td colSpan="7"><Empty>No jobs in this period.</Empty></td></tr>}
            </tbody>
            {groups.length > 1 && <tfoot><tr><td>Total</td><td className="num">{scoped.length}</td><td className="num cc">{money(rev)}</td><td className="num vc">{money(cost)}</td><td className="num mc">{money(rev - cost)}</td><td className="num">{pct(rev - cost, rev)}%</td><td></td></tr></tfoot>}
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="cardhead">{sel ? `Jobs: ${sel.label}` : 'Job details'}<div className="spacer" />{sel && <button className="btn ghost" onClick={() => setOpenKey(null)}>Clear</button>}</div>
        {sel
          ? <div className="tablewrap"><JobTable jobs={selJobs} onOpen={showJob} /></div>
          : <Empty>Click a row above to list the jobs behind it.</Empty>}
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>Months are by the date the job was created. “By vendor” splits each job by the vendor on each part line; lot charges are counted through each line’s share.</p>
    </>
  )
}

/* ---------------- Settings ---------------- */
export function SettingsPage() {
  const { settings, reload } = useData()
  const { toast } = useUI()
  const keys = ['company_name', 'address', 'city', 'state', 'zip', 'phone', 'email']
  const [f, setF] = useState(Object.fromEntries(keys.map(k => [k, settings[k] ?? ''])))
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    setSaving(true)
    try { await api.saveSettings(f); await reload(); toast('Settings saved') }
    catch (e) { toast('Could not save settings: ' + e.message, 'error') }
    setSaving(false)
  }
  return (
    <>
      <div className="pagehead"><h1>Settings</h1><div className="spacer" />
        <HelpButton title="Settings help">
          <p>• <b>Company info</b> prints at the top of all paperwork, next to the logo.</p>
          <p>• <b>Email</b>: starts in <b>test mode</b> (every email goes only to the test address). Turn on live sending once test emails look right. Every email is listed in the sent log.</p>
          <p>• <b>Certificate signature</b> is the owner’s signature printed on every Certificate of Conformance. Draw it with the mouse or a finger, or upload a picture of it.</p>
          <p>• <b>Materials</b> is the list you pick from in the Material box on parts (e.g. 6061). Material prints under the finish on vendor POs and paperwork.</p>
          <p>• <b>Board stages</b> are the colors you pick for a part on the Calendar. Rename them, change the color, or add your own. New and Delivered can be renamed but not deleted.</p>
          <p>• <b>Short names</b> for finishes, customers and vendors keep the board and driver view compact. Paperwork always uses the full name.</p>
        </HelpButton>
      </div>
      <div className="card" style={{ maxWidth: 720 }}>
        <div className="cardhead">Company info <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Prints at the top of invoices, packing lists, certificates and vendor POs</span></div>
        <div style={{ padding: 20 }}>
          <div className="formgrid">
            <Field label="Company name" full><input value={f.company_name} onChange={set('company_name')} /></Field>
            <Field label="Street address" full><input value={f.address} onChange={set('address')} /></Field>
            <Field label="City"><input value={f.city} onChange={set('city')} /></Field>
            <div className="formgrid" style={{ gap: 12 }}>
              <Field label="State"><input value={f.state} onChange={set('state')} /></Field>
              <Field label="ZIP"><input value={f.zip} onChange={set('zip')} /></Field>
            </div>
            <Field label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} /></Field>
            <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
          </div>
          <div style={{ marginTop: 18 }}><button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save settings'}</button></div>
        </div>
      </div>
      <SignatureCard />
      <EmailCard />
      <StagesCard />
      <FinishesCard />
      <MaterialsCard />
      <UsersCard />
      <PhonePagesCard />
      <PhotoShrinkCard />
      <ShortNamesCard kind="customers" />
      <ShortNamesCard kind="vendors" />
    </>
  )
}

/* Add, rename and remove finishes. These fill the finish picker on parts and jobs. */
function FinishesCard() {
  const { finishes, parts, lines, reload } = useData()
  const { toast } = useUI()
  const [newName, setNewName] = useState('')
  const [edit, setEdit] = useState(null) // { id, old, name }
  const taken = (name, id) => finishes.some(x => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase())
  const used = name => parts.filter(p => (p.finish || '').trim().toLowerCase() === name.trim().toLowerCase()).length
  const usedOnJobs = name => lines.filter(l => (l.finish || '').trim().toLowerCase() === name.trim().toLowerCase()).length

  const run = async (fn, msg) => {
    try { await fn(); await reload(); toast(msg) }
    catch (e) { toast('Something went wrong: ' + e.message, 'error') }
  }
  const add = () => {
    const n = newName.trim()
    if (!n) return
    if (taken(n)) { toast('That finish is already on the list', 'error'); return }
    run(async () => { await api.addFinish(n); setNewName('') }, `Added “${n}”`)
  }
  const rename = () => {
    const n = edit.name.trim()
    if (!n || n === edit.old) { setEdit(null); return }
    if (taken(n, edit.id)) { toast('That finish is already on the list', 'error'); return }
    const c = used(edit.old)
    if (c && !confirm(`Rename “${edit.old}” to “${n}”? ${c} part(s) using it will be updated too. Past jobs keep the old name.`)) return
    run(async () => { await api.renameFinish(edit.id, edit.old, n); setEdit(null) }, 'Finish renamed')
  }
  const remove = x => {
    const c = used(x.name)
    if (!confirm(`Remove “${x.name}” from the list?${c ? ` ${c} part(s) still use it and will keep it.` : ''}`)) return
    run(() => api.deleteFinish(x.id), 'Finish removed from the list')
  }

  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Finishes <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>The list you pick from on parts and jobs</span></div>
      <div style={{ padding: '14px 20px 20px' }}>
        <div className="withbtn" style={{ marginBottom: 14 }}>
          <input className="plaininput" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} placeholder="New finish, e.g. Type II black anodize" />
          <button className="btn primary" disabled={!newName.trim()} onClick={add}><Icon name="plus" size={16} /> Add</button>
        </div>
        <table className="grid">
          <thead><tr><th>Finish</th><th style={{ width: 150 }}>Short name <span className="muted small" style={{ fontWeight: 400 }}>(board)</span></th><th className="num">Parts</th><th className="num">Job lines</th><th></th></tr></thead>
          <tbody>
            {finishes.map(x => (
              <tr key={x.id}>
                <td>
                  {edit?.id === x.id
                    ? <input className="plaininput" autoFocus value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEdit(null) }} />
                    : x.name}
                </td>
                <td><ShortInput value={x.short_name} onSave={v => run(() => api.finishShort(x.id, v), 'Short name saved')} /></td>
                <td className="num">{used(x.name)}</td>
                <td className="num">{usedOnJobs(x.name)}</td>
                <td className="rowacts">
                  {edit?.id === x.id
                    ? <><button className="btn primary small" onClick={rename}>Save</button><button className="btn secondary small" onClick={() => setEdit(null)}>Cancel</button></>
                    : <><button className="iconbtn" title="Rename" onClick={() => setEdit({ id: x.id, old: x.name, name: x.name })}><Icon name="edit" size={16} /></button>
                       <button className="iconbtn" title="Remove from list" onClick={() => remove(x)}><Icon name="trash" size={16} /></button></>}
                </td>
              </tr>
            ))}
            {!finishes.length && <tr><td colSpan="5"><Empty>No finishes yet. Add your first one above.</Empty></td></tr>}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: 10 }}>Renaming a finish updates the parts that use it. Past jobs keep the name they were run with. Removing a finish only takes it off the list. Short names are used only on the Calendar and the driver view.</p>
      </div>
    </div>
  )
}

/* Short name box that saves when you leave it */
function ShortInput({ value, onSave, placeholder = 'e.g. CA' }) {
  const [v, setV] = useState(value || '')
  useEffect(() => { setV(value || '') }, [value])
  const done = () => { const t = v.trim(); if (t !== (value || '')) onSave(t || null) }
  return <input className="plaininput" style={{ height: 32 }} value={v} placeholder={placeholder} onChange={e => setV(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }} />
}

/* Board stages: the names and colors you pick for a part on the Calendar */
function StagesCard() {
  const { stages, bitems, reload } = useData()
  const { toast } = useUI()
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#7048e8')
  const run = async (fn, msg) => { try { await fn(); await reload(); if (msg) toast(msg) } catch (e) { toast('Something went wrong: ' + e.message, 'error') } }
  // Order = how the stages stack in the Calendar and driver pop-ups (and the legend)
  const move = (i, d) => {
    const list = [...stages]
    const [x] = list.splice(i, 1)
    list.splice(i + d, 0, x)
    run(async () => {
      for (let k = 0; k < list.length; k++) {
        const want = (k + 1) * 10
        if (list[k].sort !== want) await api.saveStage(list[k].id, { sort: want })
      }
    })
  }
  const inUse = id => bitems.filter(b => b.stage_id === id && b.loc !== 'cleared').length
  const add = () => {
    const n = newName.trim(); if (!n) return
    const sort = Math.max(0, ...stages.map(s => s.sort || 0)) + 10
    run(async () => { await api.saveStage(null, { name: n, color: newColor, sort }); setNewName('') }, `Added “${n}” at the bottom; use the arrows to move it`)
  }
  const remove = s => {
    const c = inUse(s.id)
    if (!confirm(`Delete the stage “${s.name}”?${c ? ` ${c} part(s) on the board use it and will go back to “New”.` : ''} Nothing else in the program changes.`)) return
    run(() => api.deleteStage(s.id), 'Stage deleted')
  }
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Board stages <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Picked by hand on the Calendar; colors never change on their own</span></div>
      <div style={{ padding: '14px 20px 20px' }}>
        <table className="grid">
          <thead><tr><th style={{ width: 64 }}>Order</th><th style={{ width: 70 }}>Color</th><th>Name</th><th style={{ width: 130 }}>Looks like</th><th className="num">On board</th><th></th></tr></thead>
          <tbody>
            {stages.map((s, i) => {
              const L = stageLook(s)
              const fixed = s.key === 'new' || s.key === 'done'
              return (
                <tr key={s.id}>
                  <td className="orderbtns">
                    <button className="iconbtn" title="Move up" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                    <button className="iconbtn" title="Move down" aria-label={`Move ${s.name} down`} disabled={i === stages.length - 1} onClick={() => move(i, 1)}>▼</button>
                  </td>
                  <td><input type="color" aria-label={`Color for ${s.name}`} value={s.color} onChange={e => run(() => api.saveStage(s.id, { color: e.target.value }))} style={{ width: 44, height: 30, padding: 0, border: '1px solid #8d9096', borderRadius: 4 }} /></td>
                  <td><ShortInput value={s.name} placeholder="Stage name" onSave={v => v && run(() => api.saveStage(s.id, { name: v }), 'Stage renamed')} /></td>
                  <td><span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 4, border: `1px ${L.style} ${L.border}`, background: L.bg, color: L.fg, fontSize: 13 }}>{s.name}</span></td>
                  <td className="num">{inUse(s.id)}</td>
                  <td className="rowacts">{fixed ? <span className="muted small">built in</span> : <button className="iconbtn" title="Delete stage" onClick={() => remove(s)}><Icon name="trash" size={16} /></button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="withbtn" style={{ marginTop: 14 }}>
          <input type="color" aria-label="New stage color" value={newColor} onChange={e => setNewColor(e.target.value)} style={{ width: 44, height: 38, padding: 0, border: '1px solid #8d9096', borderRadius: 4, flex: 'none' }} />
          <input className="plaininput" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} placeholder="New stage, e.g. Waiting on paperwork" />
          <button className="btn primary" disabled={!newName.trim()} onClick={add}><Icon name="plus" size={16} /> Add stage</button>
        </div>
      </div>
    </div>
  )
}

/* Customer and vendor short names, used only on the Calendar and driver view */
function ShortNamesCard({ kind }) {
  const data = useData()
  const { toast } = useUI()
  const isCust = kind === 'customers'
  const rows = isCust ? data.customers : data.vendors
  const save = async (id, v) => {
    try { await (isCust ? api.customerShort : api.vendorShort)(id, v); await data.reload(); toast('Short name saved') } catch (e) { toast('Something went wrong: ' + e.message, 'error') }
  }
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16, marginBottom: isCust ? 0 : 30 }}>
      <div className="cardhead">{isCust ? 'Customer' : 'Vendor'} short names <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Used only on the Calendar and driver view</span></div>
      <div style={{ padding: '14px 20px 20px' }}>
        <table className="grid">
          <thead><tr><th>{isCust ? 'Customer' : 'Vendor'}</th><th style={{ width: 200 }}>Short name</th></tr></thead>
          <tbody>
            {rows.map(r => <tr key={r.id}><td>{r.name}</td><td><ShortInput value={r.short_name} placeholder={isCust ? 'e.g. York' : 'e.g. QMF'} onSave={x => save(r.id, x)} /></td></tr>)}
            {!rows.length && <tr><td colSpan="2"><Empty>No {kind} yet.</Empty></td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* One-time: shrink photos saved before photos were shrunk on upload */
function PhotoShrinkCard() {
  const { photos, reload } = useData()
  const { toast } = useUI()
  const old = photos.filter(p => !p.thumb_path)
  const [prog, setProg] = useState(null)
  if (!old.length && !prog) return null
  const run = async () => {
    let before = 0, after = 0, done = 0, failed = 0
    setProg({ done, total: old.length })
    for (const p of old) {
      try { const r = await api.shrinkOldPhoto(p); before += r.before; after += r.after } catch { failed++ }
      done++
      setProg({ done, total: old.length })
    }
    await reload()
    const mb = n => (n / 1048576).toFixed(1)
    setProg({ done, total: old.length, msg: `Done: ${mb(before)} MB became ${mb(after)} MB.${failed ? ` ${failed} could not be shrunk.` : ''}` })
    toast('Older photos shrunk')
  }
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Older photos</div>
      <div style={{ padding: '14px 20px 18px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>{prog?.msg || (prog ? `Shrinking ${prog.done} of ${prog.total}…` : `${old.length} photo${old.length === 1 ? '' : 's'} saved before photos were shrunk on upload. Shrinking makes them load faster and use much less storage. The big originals are removed.`)}</span>
        {!prog && <button className="btn primary" onClick={run}>Shrink {old.length} photo{old.length === 1 ? '' : 's'}</button>}
      </div>
    </div>
  )
}

/* Links to the phone pages (driver view, photo helper) */
function PhonePagesCard() {
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  const rows = [['Driver view', '/driver', 'Read-only schedule and vendors for the driver.'], ['Photos', '/photos', 'For a helper: find a part and add or delete its photos. Nothing else.']]
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Phone pages <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Open on the phone and “Add to Home Screen”</span></div>
      <div style={{ padding: '10px 20px 16px' }}>
        {rows.map(([n, path, d]) => (
          <div key={path} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid #eef0f2', flexWrap: 'wrap' }}>
            <b style={{ width: 110 }}>{n}</b>
            <a className="link" href={path} target="_blank" rel="noreferrer">{base}{path}</a>
            <span className="muted small" style={{ flexBasis: '100%', marginLeft: 122 }}>{d}</span>
          </div>
        ))}
        <p className="muted small" style={{ margin: '10px 0 0' }}>These pages ask for a sign-in. Office accounts and driver/photos accounts can open them.</p>
      </div>
    </div>
  )
}

/* The owner's signature for certificates: draw it or upload a picture. Stored as a small image. */
function SignatureCard() {
  const { settings, reload } = useData()
  const { toast } = useUI()
  const [name, setName] = useState(settings.signer_name || '')
  const [title, setTitle] = useState(settings.signer_title || '')
  const [sig, setSig] = useState(settings.signature || '')
  const [drawing, setDrawing] = useState(false)
  const [saving, setSaving] = useState(false)
  const canvas = useRef(null)
  const pen = useRef(null)
  const changed = sig !== (settings.signature || '') || name !== (settings.signer_name || '') || title !== (settings.signer_title || '')

  const startDraw = () => {
    setDrawing(true)
    setTimeout(() => { const c = canvas.current; if (!c) return; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height) }, 0)
  }
  const pt = e => { const r = canvas.current.getBoundingClientRect(); return [(e.clientX - r.left) * (canvas.current.width / r.width), (e.clientY - r.top) * (canvas.current.height / r.height)] }
  const down = e => { e.preventDefault(); canvas.current.setPointerCapture(e.pointerId); pen.current = pt(e) }
  const move = e => {
    if (!pen.current) return
    const [x, y] = pt(e); const c = canvas.current.getContext('2d')
    c.strokeStyle = '#0b1f4d'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round'
    c.beginPath(); c.moveTo(...pen.current); c.lineTo(x, y); c.stroke(); pen.current = [x, y]
  }
  const up = () => { pen.current = null }
  const useDrawing = () => { setSig(canvas.current.toDataURL('image/png')); setDrawing(false) }
  const upload = async e => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    const img = new Image()
    img.onload = () => {
      const w = Math.min(600, img.width), h = Math.round(img.height * w / img.width)
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h)
      setSig(c.toDataURL('image/png')); URL.revokeObjectURL(img.src)
    }
    img.onerror = () => toast('That picture could not be opened. Try a PNG or JPG.', 'error')
    img.src = URL.createObjectURL(file)
  }
  const save = async () => {
    setSaving(true)
    try { await api.saveSettings({ signature: sig || null, signer_name: name.trim() || null, signer_title: title.trim() || null }); await reload(); toast('Signature saved') }
    catch (e) { toast('Could not save the signature: ' + e.message, 'error') }
    setSaving(false)
  }
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Certificate signature <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Printed on every Certificate of Conformance</span></div>
      <div style={{ padding: 20 }}>
        <div className="sigbox">
          {drawing
            ? <canvas ref={canvas} width={600} height={180} className="sigpad" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Draw your signature here" />
            : sig ? <img src={sig} alt="Saved signature" /> : <span className="muted">No signature yet</span>}
        </div>
        <div className="sigbtns">
          {drawing
            ? <><button className="btn primary small" onClick={useDrawing}>Use this signature</button><button className="btn secondary small" onClick={startDraw}>Clear</button><button className="btn ghost small" onClick={() => setDrawing(false)}>Cancel</button></>
            : <><button className="btn secondary small" onClick={startDraw}>Draw signature</button>
              <label className="btn secondary small">Upload a picture<input type="file" accept="image/*" hidden onChange={upload} /></label>
              {sig && <button className="btn ghost small" onClick={() => setSig('')}>Remove</button>}</>}
        </div>
        <div className="formgrid" style={{ marginTop: 14 }}>
          <Field label="Name under the signature"><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Dan Paturzo" /></Field>
          <Field label="Title"><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. President" /></Field>
        </div>
        <div style={{ marginTop: 16 }}><button className="btn primary" disabled={!changed || saving || drawing} onClick={save}>{saving ? 'Saving…' : 'Save signature'}</button></div>
      </div>
    </div>
  )
}

/* Add, rename and remove materials. These fill the Material picker on parts. */
function MaterialsCard() {
  const { materials, parts, reload } = useData()
  const { toast } = useUI()
  const [newName, setNewName] = useState('')
  const [edit, setEdit] = useState(null) // { id, old, name }
  const taken = (name, id) => materials.some(x => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase())
  const used = name => parts.filter(p => (p.material || '').trim().toLowerCase() === name.trim().toLowerCase()).length
  const run = async (fn, msg) => {
    try { await fn(); await reload(); toast(msg) }
    catch (e) { toast('Something went wrong: ' + e.message, 'error') }
  }
  const add = () => {
    const n = newName.trim()
    if (!n) return
    if (taken(n)) { toast('That material is already on the list', 'error'); return }
    run(async () => { await api.addMaterial(n); setNewName('') }, `Added “${n}”`)
  }
  const rename = () => {
    const n = edit.name.trim()
    if (!n || n === edit.old) { setEdit(null); return }
    if (taken(n, edit.id)) { toast('That material is already on the list', 'error'); return }
    const c = used(edit.old)
    if (c && !confirm(`Rename “${edit.old}” to “${n}”? ${c} part(s) using it will be updated too.`)) return
    run(async () => { await api.renameMaterial(edit.id, edit.old, n); setEdit(null) }, 'Material renamed')
  }
  const remove = x => {
    const c = used(x.name)
    if (!confirm(`Remove “${x.name}” from the list?${c ? ` ${c} part(s) still use it and will keep it.` : ''}`)) return
    run(() => api.deleteMaterial(x.id), 'Material removed from the list')
  }
  return (
    <div className="card" style={{ maxWidth: 720, marginTop: 16 }}>
      <div className="cardhead">Materials <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>The list you pick from in the Material box on parts</span></div>
      <div style={{ padding: '14px 20px 20px' }}>
        <div className="withbtn" style={{ marginBottom: 14 }}>
          <input className="plaininput" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} placeholder="New material, e.g. 6061-T6" />
          <button className="btn primary" disabled={!newName.trim()} onClick={add}><Icon name="plus" size={16} /> Add</button>
        </div>
        <table className="grid">
          <thead><tr><th>Material</th><th className="num">Parts</th><th></th></tr></thead>
          <tbody>
            {materials.map(x => (
              <tr key={x.id}>
                <td>
                  {edit?.id === x.id
                    ? <input className="plaininput" autoFocus value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEdit(null) }} />
                    : x.name}
                </td>
                <td className="num">{used(x.name)}</td>
                <td className="rowacts">
                  {edit?.id === x.id
                    ? <><button className="btn primary small" onClick={rename}>Save</button><button className="btn secondary small" onClick={() => setEdit(null)}>Cancel</button></>
                    : <><button className="iconbtn" title="Rename" onClick={() => setEdit({ id: x.id, old: x.name, name: x.name })}><Icon name="edit" size={16} /></button>
                       <button className="iconbtn" title="Remove from list" onClick={() => remove(x)}><Icon name="trash" size={16} /></button></>}
                </td>
              </tr>
            ))}
            {!materials.length && <tr><td colSpan="3"><Empty>No materials yet. Add your first one above.</Empty></td></tr>}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: 10 }}>Renaming a material updates the parts that use it. Removing one only takes it off the list.</p>
      </div>
    </div>
  )
}

/* Email: test mode / live, test address, message templates, and the log of every email */
function EmailCard() {
  const { settings, reload } = useData()
  const { toast } = useUI()
  const [testTo, setTestTo] = useState(settings.email_test_to || 'lifinishing@gmail.com')
  const [poMsg, setPoMsg] = useState(settings.email_po_message || DEFAULT_PO_MESSAGE)
  const [invMsg, setInvMsg] = useState(settings.email_invoice_message || DEFAULT_INVOICE_MESSAGE)
  const [log, setLog] = useState(null)
  const live = !!settings.email_live
  const loadLog = () => supabase.from('email_log').select('*').order('created_at', { ascending: false }).limit(40).then(({ data }) => setLog(data || []))
  useEffect(() => { loadLog() }, [])
  const save = async fields => {
    try { await api.saveSettings(fields); await reload(); toast('Email settings saved') } catch (e) { toast('Could not save: ' + e.message, 'error') }
  }
  const setLive = on => {
    if (on && !confirm('Turn on LIVE sending?\n\nEmails will go to the real vendor and customer addresses (with a copy to accounting@lifinishing.com).\n\nOnly do this once the lifinishing.com email setup is finished and test emails look right.')) return
    save({ email_live: on })
  }
  const today = new Date().toDateString()
  const todayCount = (log || []).filter(r => r.status === 'sent' && new Date(r.created_at).toDateString() === today).reduce((n, r) => n + (r.delivered_to || []).length + (r.test_mode ? 0 : 1), 0)
  return (
    <div className="card" style={{ maxWidth: 900, marginTop: 16 }}>
      <div className="cardhead">Email <span className="muted small" style={{ fontWeight: 400, marginLeft: 8 }}>Emailing vendor POs and invoices</span></div>
      <div style={{ padding: 20 }}>
        <div className={'emmode ' + (live ? 'live' : 'test')}>
          <div>
            <b>{live ? 'LIVE: emails go to the real addresses' : 'TEST MODE: every email goes only to the test address'}</b>
            <div className="small">{live ? 'A copy of each email goes to accounting@lifinishing.com.' : 'The subject shows who it would have gone to. Nothing reaches a vendor or customer.'}</div>
          </div>
          <button className={'btn ' + (live ? 'secondary' : 'primary')} onClick={() => setLive(!live)}>{live ? 'Switch back to test mode' : 'Turn on live sending'}</button>
        </div>
        <div className="formgrid" style={{ marginTop: 14 }}>
          <Field label="Test address" hint="Where test emails go."><div className="withbtn"><input className="plaininput" value={testTo} onChange={e => setTestTo(e.target.value)} /><button className="btn secondary small" disabled={testTo.trim() === (settings.email_test_to || '')} onClick={() => save({ email_test_to: testTo.trim() })}>Save</button></div></Field>
          <Field label="Sent today"><div style={{ paddingTop: 8 }}>{todayCount} of 100 (free email plan’s daily limit; each To/CC/copy counts)</div></Field>
          <Field label="Message for vendor POs" full hint="{PO}, {COMPANY} and {PHONE} are filled in automatically."><textarea rows={5} value={poMsg} onChange={e => setPoMsg(e.target.value)} /></Field>
          <Field label="Message for invoices" full hint="{INVOICE}, {CUSTPO}, {COMPANY} and {PHONE} are filled in automatically."><textarea rows={5} value={invMsg} onChange={e => setInvMsg(e.target.value)} /></Field>
        </div>
        <button className="btn primary" style={{ marginTop: 10 }} disabled={poMsg === (settings.email_po_message || DEFAULT_PO_MESSAGE) && invMsg === (settings.email_invoice_message || DEFAULT_INVOICE_MESSAGE)} onClick={() => save({ email_po_message: poMsg, email_invoice_message: invMsg })}>Save messages</button>

        <div className="cardsub" style={{ marginTop: 20, display: 'flex', alignItems: 'center' }}><b>Sent log</b><div className="spacer" /><button className="btn ghost small" onClick={loadLog}>Refresh</button></div>
        {!log && <div className="muted">Loading…</div>}
        {log && !log.length && <div className="muted">No emails yet.</div>}
        {log && log.length > 0 && (
          <table className="grid emlog">
            <thead><tr><th>When</th><th>Document</th><th>To</th><th>Status</th><th>By</th></tr></thead>
            <tbody>{log.map(r => (
              <tr key={r.id}>
                <td>{new Date(r.created_at).toLocaleString()}</td>
                <td>{r.doc_label} · {r.company_name}</td>
                <td>{[...(r.to_addrs || []), ...(r.cc_addrs || [])].join(', ')}{r.test_mode && <div className="muted small">test → {(r.delivered_to || []).join(', ')}</div>}</td>
                <td><span className={'emstatus ' + r.status}>{{ holding: 'Waiting (undo time)', sending: 'Sending', sent: 'Sent', cancelled: 'Undone', failed: 'Failed' }[r.status]}</span>{r.error && <div className="small" style={{ color: '#c5221f' }}>{r.error}</div>}</td>
                <td>{r.sent_by_name || ''}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}
