import { useMemo, useState } from 'react'
import { useData } from '../lib/data'
import { dateFmt, matches, money, money0, monthKey, monthLabel, pct, unit } from '../lib/format'
import { partHistory } from '../lib/history'
import { Empty, Icon, Stat, useUI } from './ui'
import { JobTable } from './PeoplePanels'

/* ---------------- Dashboard ---------------- */
export function Dashboard() {
  const { jobs, vendors, lines, customerById } = useData()
  const { openPanel, showJob } = useUI()
  const open = jobs.filter(j => j.status === 'open')
  const openVal = open.reduce((s, j) => s + (j.customer_total || 0), 0)
  const openCost = open.reduce((s, j) => s + (j.vendor_total || 0), 0)
  const thisMonth = monthKey(new Date())
  const mtd = jobs.filter(j => monthKey(j.created_at) === thisMonth)
  const mtdVal = mtd.reduce((s, j) => s + (j.customer_total || 0), 0)
  const mtdMargin = mtdVal - mtd.reduce((s, j) => s + (j.vendor_total || 0), 0)
  const openIds = new Set(open.map(j => j.id))
  const byPartner = vendors.map(v => ({
    v, val: lines.filter(l => l.vid === v.id && openIds.has(l.job_id)).reduce((s, l) => s + l.quantity * (l.vendor_price || 0), 0),
  })).filter(p => p.val > 0).sort((a, b) => b.val - a.val)
  const maxP = Math.max(...byPartner.map(p => p.val), 1)
  const hour = new Date().getHours()

  return (
    <>
      <div className="pagehead">
        <h1>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}</h1><div className="spacer" />
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form' })}><Icon name="plus" size={16} /> New job</button>
      </div>
      <div className="kpis">
        <div className="card"><Stat k="Open jobs" v={open.length} s={money0(openVal) + ' to bill'} /></div>
        <div className="card"><Stat k="Partner cost (open)" v={money0(openCost)} s={`across ${byPartner.length} partners`} /></div>
        <div className="card"><Stat k="This month" v={money0(mtdVal)} s={`${mtd.length} jobs created`} /></div>
        <div className="card"><Stat k="Margin this month" v={pct(mtdMargin, mtdVal) + '%'} color="var(--green-d)" s={money0(mtdMargin)} /></div>
      </div>
      <div className="two">
        <div className="card">
          <div className="cardhead">Open jobs</div>
          <div className="tablewrap">
            <table className="grid">
              <thead><tr><th>Job #</th><th>Customer</th><th>PO</th><th>Created</th><th className="num">Customer total</th></tr></thead>
              <tbody>
                {open.slice(0, 12).map(j => (
                  <tr key={j.id} className="click" onClick={() => showJob(j.id)}>
                    <td className="link">{j.job_number}</td><td>{customerById[j.customer_id]?.name || '—'}</td><td>{j.customer_po || '—'}</td><td>{dateFmt(j.created_at)}</td><td className="num">{money(j.customer_total)}</td>
                  </tr>
                ))}
                {!open.length && <tr><td colSpan="5"><Empty>No open jobs.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="cardhead">Open work by partner</div>
          <div style={{ padding: '8px 0 14px' }}>
            {byPartner.map(p => (
              <div className="hbar click" key={p.v.id} onClick={() => openPanel({ type: 'vendor', id: p.v.id })}>
                <div className="row"><span>{p.v.name}</span><b>{money0(p.val)}</b></div>
                <div className="track"><div className="fill" style={{ width: (p.val / maxP) * 100 + '%' }} /></div>
              </div>
            ))}
            {!byPartner.length && <Empty>No partner work on open jobs.</Empty>}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------------- Parts ---------------- */
export function PartsPage() {
  const data = useData()
  const { parts, customers, customerById, vendorById } = data
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  const [cust, setCust] = useState('')
  const rows = parts
    .filter(p => (!cust || p.customer_id === cust) && matches(q, p.part_number, p.description, p.finish, p.notes, customerById[p.customer_id]?.name))
    .map(p => {
      const h = partHistory(p.id, data)
      return { p, h, last: h[0] }
    })
  return (
    <>
      <div className="pagehead"><h1>Parts</h1><div className="spacer" /><button className="btn primary" onClick={() => openPanel({ type: 'part-form', customerId: cust || undefined })}><Icon name="plus" size={16} /> New part</button></div>
      <div className="card">
        <div className="listtools">
          <select value={cust} onChange={e => setCust(e.target.value)}>
            <option value="">All customers</option>
            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input placeholder="Search part #, description, finish" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>Part #</th><th>Description</th><th>Customer</th><th>Finish spec</th><th className="num">Last price</th><th className="num">Last cost</th><th>Last partner</th><th className="num">Times run</th><th>Last run</th></tr></thead>
            <tbody>
              {rows.map(({ p, h, last }) => (
                <tr key={p.id} className="click" onClick={() => openPanel({ type: 'part', id: p.id })}>
                  <td className="link">{p.part_number}</td><td>{p.description}</td><td>{customerById[p.customer_id]?.name || '—'}</td><td>{p.finish || '—'}</td>
                  <td className="num">{last ? unit(last.customer_price) : p.last_price != null ? unit(p.last_price) : '—'}</td>
                  <td className="num">{last ? unit(last.vendor_price) : '—'}</td>
                  <td>{vendorById[last?.vid]?.name || '—'}</td>
                  <td className="num">{new Set(h.map(l => l.job_id)).size}</td>
                  <td>{last ? dateFmt(last.job.created_at) : '—'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan="9"><Empty>No parts match.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

/* ---------------- Customers / Partners lists ---------------- */
export function CustomersPage() {
  const { customers, jobs, parts } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  return (
    <>
      <div className="pagehead"><h1>Customers</h1><div className="spacer" /><button className="btn primary" onClick={() => openPanel({ type: 'customer-form' })}><Icon name="plus" size={16} /> New customer</button></div>
      <div className="card">
        <div className="listtools"><input placeholder="Search customers" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>Customer</th><th className="num">Open jobs</th><th className="num">Open value</th><th className="num">Invoiced (all time)</th><th className="num">Parts</th><th>Last job</th></tr></thead>
            <tbody>
              {customers.filter(c => matches(q, c.name, c.notes)).map(c => {
                const mine = jobs.filter(j => j.customer_id === c.id)
                const op = mine.filter(j => j.status === 'open')
                return (
                  <tr key={c.id} className="click" onClick={() => openPanel({ type: 'customer', id: c.id })}>
                    <td className="link">{c.name}</td><td className="num">{op.length}</td>
                    <td className="num">{money(op.reduce((s, j) => s + (j.customer_total || 0), 0))}</td>
                    <td className="num">{money(mine.filter(j => j.status === 'invoiced').reduce((s, j) => s + (j.customer_total || 0), 0))}</td>
                    <td className="num">{parts.filter(p => p.customer_id === c.id).length}</td>
                    <td>{mine[0] ? dateFmt(mine[0].created_at) : '—'}</td>
                  </tr>
                )
              })}
              {!customers.length && <tr><td colSpan="6"><Empty>No customers yet.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export function VendorsPage() {
  const { vendors, lines, jobById } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')
  return (
    <>
      <div className="pagehead"><h1>Partners</h1><div className="spacer" /><button className="btn primary" onClick={() => openPanel({ type: 'vendor-form' })}><Icon name="plus" size={16} /> New partner</button></div>
      <div className="card">
        <div className="listtools"><input placeholder="Search partners" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>Partner</th><th>Notes</th><th className="num">Open jobs</th><th className="num">Cost on open jobs</th><th>Partner since</th></tr></thead>
            <tbody>
              {vendors.filter(v => matches(q, v.name, v.notes)).map(v => {
                const mine = lines.filter(l => l.vid === v.id && jobById[l.job_id]?.status === 'open')
                return (
                  <tr key={v.id} className="click" onClick={() => openPanel({ type: 'vendor', id: v.id })}>
                    <td className="link">{v.name}</td><td className="muted">{v.notes}</td>
                    <td className="num">{new Set(mine.map(l => l.job_id)).size}</td>
                    <td className="num">{money(mine.reduce((s, l) => s + l.quantity * (l.vendor_price || 0), 0))}</td>
                    <td>{dateFmt(v.created_at)}</td>
                  </tr>
                )
              })}
              {!vendors.length && <tr><td colSpan="5"><Empty>No partners yet.</Empty></td></tr>}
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
    if (by === 'partner') {
      lines.filter(l => scopedIds.has(l.job_id)).forEach(l =>
        add(l.vid || 'none', vendorById[l.vid]?.name || 'No partner', l.quantity * (l.customer_price || 0), l.quantity * (l.vendor_price || 0), l.job_id))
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
  const best = groups.length ? groups.reduce((a, b) => (pct(b.rev - b.cost, b.rev) > pct(a.rev - a.cost, a.rev) ? b : a)) : null

  return (
    <>
      <div className="pagehead">
        <h1>Profit</h1><div className="spacer" />
        <select className="ctl" value={year} onChange={e => { setYear(e.target.value); setOpenKey(null) }}>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
          <option value="all">All time</option>
        </select>
        <select className="ctl" value={status} onChange={e => { setStatus(e.target.value); setOpenKey(null) }}>
          <option value="all">All jobs</option><option value="invoiced">Invoiced only</option><option value="open">Open only</option>
        </select>
      </div>
      <div className="kpis">
        <div className="card"><Stat k="Billed to customers" v={money0(rev)} s={`${scoped.length} jobs`} /></div>
        <div className="card"><Stat k="Partner cost" v={money0(cost)} /></div>
        <div className="card"><Stat k="Profit" v={money0(rev - cost)} color={rev - cost >= 0 ? 'var(--green-d)' : 'var(--red)'} /></div>
        <div className="card"><Stat k="Margin" v={pct(rev - cost, rev) + '%'} s={best && by !== 'month' ? `Best: ${best.label}` : ''} /></div>
      </div>
      <div className="card">
        <div className="tabs">
          {[['month', 'By month'], ['customer', 'By customer'], ['partner', 'By partner']].map(([k, l]) => (
            <div key={k} className={'tab' + (by === k ? ' active' : '')} onClick={() => { setBy(k); setOpenKey(null) }}>{l}</div>
          ))}
        </div>
        <div className="tablewrap">
          <table className="grid">
            <thead><tr><th>{by === 'month' ? 'Month' : by === 'customer' ? 'Customer' : 'Partner'}</th><th className="num">Jobs</th><th className="num">Billed</th><th className="num">Partner cost</th><th className="num">Profit</th><th className="num">Margin</th><th style={{ width: '22%' }}></th></tr></thead>
            <tbody>
              {groups.map(x => {
                const p = x.rev - x.cost
                const maxRev = Math.max(...groups.map(g => g.rev), 1)
                return (
                  <tr key={x.key} className={'click' + (openKey === x.key ? ' selrow' : '')} onClick={() => setOpenKey(openKey === x.key ? null : x.key)}>
                    <td className="link">{x.label}</td><td className="num">{x.jobIds.size}</td><td className="num">{money(x.rev)}</td><td className="num">{money(x.cost)}</td>
                    <td className="num" style={{ color: p < 0 ? 'var(--red)' : 'var(--green-d)', fontWeight: 600 }}>{money(p)}</td><td className="num">{pct(p, x.rev)}%</td>
                    <td><div className="minibar"><div style={{ width: (x.rev / maxRev) * 100 + '%' }}><div style={{ width: Math.max(0, pct(p, x.rev)) + '%' }} /></div></div></td>
                  </tr>
                )
              })}
              {!groups.length && <tr><td colSpan="7"><Empty>No jobs in this period.</Empty></td></tr>}
            </tbody>
            {groups.length > 1 && <tfoot><tr><td>Total</td><td className="num">{scoped.length}</td><td className="num">{money(rev)}</td><td className="num">{money(cost)}</td><td className="num">{money(rev - cost)}</td><td className="num">{pct(rev - cost, rev)}%</td><td></td></tr></tfoot>}
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="cardhead">{sel ? `Jobs: ${sel.label}` : 'Job details'}<div className="spacer" />{sel && <button className="btn ghost" onClick={() => setOpenKey(null)}>Clear</button>}</div>
        {sel
          ? <div className="tablewrap"><JobTable jobs={selJobs} onOpen={showJob} /></div>
          : <Empty>Click a row above to list the jobs behind it.</Empty>}
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>Months are by the date the job was created. “By partner” splits each job by the partner on each part line (or the job’s main partner if a line has none).</p>
    </>
  )
}

