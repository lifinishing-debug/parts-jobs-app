import { useEffect, useMemo, useState } from 'react'
import { api, useData } from '../lib/data'
import { finishesFrom } from '../lib/history'
import { dateFmt, matches, money, money0, num, pct, unit } from '../lib/format'
import { Empty, Icon, Pill, Stat, useUI } from './ui'
import Photos from './Photos'

function MoneyBar({ jobs }) {
  const open = jobs.filter(j => j.status === 'open')
  const since = Date.now() - 30 * 864e5
  const inv = jobs.filter(j => j.status === 'invoiced' && new Date(j.updated_at || j.created_at) >= since)
  const segs = [
    { lbl: `${open.length} open ${open.length === 1 ? 'job' : 'jobs'} to bill`, amt: open.reduce((s, j) => s + (j.customer_total || 0), 0), color: 'var(--blue)' },
    { lbl: 'Partner cost on open jobs', amt: open.reduce((s, j) => s + (j.vendor_total || 0), 0), color: 'var(--orange)' },
    { lbl: `${inv.length} invoiced, last 30 days`, amt: inv.reduce((s, j) => s + (j.customer_total || 0), 0), color: 'var(--green)' },
  ]
  const total = segs.reduce((s, x) => s + x.amt, 0) || 1
  return (
    <div className="card moneybar">
      {segs.map(s => (
        <div className="seg" key={s.lbl} style={{ flex: Math.max(s.amt / total, 0.2) }}>
          <div className="amt">{money0(s.amt)}</div>
          <div className="lbl">{s.lbl}</div>
          <div className="bar" style={{ background: s.color }} />
        </div>
      ))}
    </div>
  )
}

export default function JobsPage({ selectedId, setSelectedId, filter, setFilter }) {
  const { jobs, customerById, vendorById, lines, partById } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')

  const list = useMemo(() => jobs.filter(j => {
    if (filter !== 'all' && j.status !== filter) return false
    const partNums = lines.filter(l => l.job_id === j.id).map(l => partById[l.part_id]?.part_number).join(' ')
    return matches(q, j.job_number, j.customer_po, customerById[j.customer_id]?.name, vendorById[j.partner_id]?.name, partNums, j.notes)
  }), [jobs, filter, q, lines, partById, customerById, vendorById])

  // Pick the first job when nothing is selected (desktop only)
  useEffect(() => {
    if (!selectedId && list.length && window.innerWidth > 900) setSelectedId(list[0].id)
  }, [selectedId, list, setSelectedId])

  const selected = jobs.find(j => j.id === selectedId)

  return (
    <>
      <div className="pagehead">
        <h1>Jobs</h1><div className="spacer" />
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form' })}><Icon name="plus" size={16} /> New job</button>
      </div>
      <MoneyBar jobs={jobs} />
      <div className={'split' + (selected ? ' hasdetail' : '')}>
        <div className="card listcard">
          <div className="listtools">
            <select value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="open">Open</option><option value="invoiced">Invoiced</option><option value="all">All</option>
            </select>
            <input placeholder="Filter by job #, PO, customer, part #" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="listcount">{list.length} {list.length === 1 ? 'job' : 'jobs'}</div>
          <div className="joblist">
            {list.map(j => (
              <div key={j.id} className={'jobrow' + (j.id === selectedId ? ' sel' : '')} onClick={() => setSelectedId(j.id)}>
                <div className="l">
                  <div className="num">{j.job_number}</div>
                  <div className="po">PO {j.customer_po || 'none'} · {dateFmt(j.created_at)}</div>
                  <div className="cust">{customerById[j.customer_id]?.name || 'No customer'}</div>
                </div>
                <div className="r">
                  <div className="money">{money0(j.customer_total)}</div>
                  <Pill status={j.status} />
                </div>
              </div>
            ))}
            {!list.length && <Empty>No jobs match.</Empty>}
          </div>
        </div>
        <div className="card detail">
          {selected
            ? <JobDetail key={selected.id} job={selected} onBack={() => setSelectedId(null)} />
            : <div className="empty">Select a job to see details</div>}
        </div>
      </div>
    </>
  )
}

function JobDetail({ job, onBack }) {
  const data = useData()
  const { customerById, vendorById, partById, lines, reload } = data
  const { openPanel, toast } = useUI()
  const [tab, setTab] = useState('parts')
  const [editing, setEditing] = useState(null)
  const [photoCount, setPhotoCount] = useState(null)
  const jobLines = lines.filter(l => l.job_id === job.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const cust = customerById[job.customer_id]
  const partner = vendorById[job.partner_id]
  const ct = job.customer_total || 0, vt = job.vendor_total || 0
  const margin = ct - vt
  const finishes = finishesFrom(data)

  const setStatus = async status => {
    try { await api.setJobStatus(job.id, status); await reload(); toast(status === 'invoiced' ? 'Job marked as invoiced' : 'Job reopened') }
    catch (e) { toast('Could not update status: ' + e.message, 'error') }
  }
  const remove = async () => {
    if (!confirm(`Delete job ${job.job_number} and its ${jobLines.length} part line(s)? This can’t be undone.`)) return
    try { await api.deleteJob(job.id); await reload(); toast('Job deleted'); onBack() }
    catch (e) { toast('Could not delete job: ' + e.message, 'error') }
  }
  const saveLine = async () => {
    try {
      await api.updateLine(editing.id, {
        part_id: editing.part_id,
        quantity: Math.max(1, parseInt(editing.quantity) || 1),
        customer_price: num(editing.customer_price),
        vendor_price: num(editing.vendor_price),
        vendor_id: editing.vendor_id || null,
        finish: (editing.finish || '').trim() || null,
      })
      setEditing(null)
      await reload()
      toast('Line saved, totals updated')
    } catch (e) { toast('Could not save line: ' + e.message, 'error') }
  }
  const removeLine = async l => {
    if (!confirm(`Remove ${partById[l.part_id]?.part_number || 'this part'} from the job?`)) return
    try { await api.deleteLine(l.id); await reload(); toast('Line removed, totals updated') }
    catch (e) { toast('Could not remove line: ' + e.message, 'error') }
  }
  const ed = k => e => setEditing({ ...editing, [k]: e.target.value })

  return (
    <>
      <div className="dhead">
        <button className="iconbtn backbtn" onClick={onBack} aria-label="Back to list"><Icon name="back" /></button>
        <div style={{ minWidth: 0 }}>
          <h2>Job {job.job_number} <Pill status={job.status} /></h2>
          <div className="sub">
            {cust ? <a className="link" onClick={() => openPanel({ type: 'customer', id: cust.id })}>{cust.name}</a> : 'No customer'} · PO {job.customer_po || 'none'} · Created {dateFmt(job.created_at)}
          </div>
        </div>
        <div className="acts">
          <button className="btn secondary" onClick={() => openPanel({ type: 'job-form', id: job.id })}><Icon name="edit" size={16} /> Edit</button>
          <button className="btn secondary" onClick={() => openPanel({ type: 'print', jobId: job.id })}><Icon name="print" size={16} /> Print</button>
          {job.status === 'open'
            ? <button className="btn primary" onClick={() => setStatus('invoiced')}>Mark as invoiced</button>
            : <button className="btn secondary" onClick={() => setStatus('open')}>Reopen</button>}
        </div>
      </div>

      <div className="stats four">
        <Stat k="Customer total" v={money(ct)} />
        <Stat k="Partner total" v={money(vt)} />
        <Stat k="Margin" v={money(margin)} color={margin >= 0 ? 'var(--green-d)' : 'var(--red)'} />
        <Stat k="Margin %" v={pct(margin, ct) + '%'} />
      </div>

      <div className="info">
        <div><div className="k">Customer</div><div className="v">{cust?.name || '—'}</div></div>
        <div><div className="k">Customer PO</div><div className="v">{job.customer_po || '—'}</div></div>
        <div><div className="k">Main partner</div><div className="v">{partner ? <a className="link" onClick={() => openPanel({ type: 'vendor', id: partner.id })}>{partner.name}</a> : '—'}</div></div>
        <div><div className="k">Created</div><div className="v">{dateFmt(job.created_at)}</div></div>
        <div><div className="k">Last updated</div><div className="v">{dateFmt(job.updated_at)}</div></div>
        <div><div className="k">Pieces</div><div className="v">{jobLines.reduce((s, l) => s + (l.quantity || 0), 0).toLocaleString()} on {jobLines.length} {jobLines.length === 1 ? 'line' : 'lines'}</div></div>
      </div>

      <div className="tabs">
        <div className={'tab' + (tab === 'parts' ? ' active' : '')} onClick={() => setTab('parts')}>Parts ({jobLines.length})</div>
        <div className={'tab' + (tab === 'photos' ? ' active' : '')} onClick={() => setTab('photos')}>Photos{photoCount != null ? ` (${photoCount})` : ''}</div>
        <div className={'tab' + (tab === 'notes' ? ' active' : '')} onClick={() => setTab('notes')}>Notes{job.notes ? ' •' : ''}</div>
      </div>

      <div className="tabbody">
        {tab === 'parts' && (
          <>
            <datalist id="finish-list-job">{finishes.map(f => <option key={f} value={f} />)}</datalist>
            <div className="tablewrap">
              <table className="grid">
                <thead><tr><th>Part #</th><th>Description</th><th>Finish</th><th className="num">Qty</th><th className="num">Price</th><th>Partner</th><th className="num">Cost</th><th className="num">Amount</th><th className="num">Margin</th><th></th></tr></thead>
                <tbody>
                  {jobLines.map(l => {
                    const p = partById[l.part_id]
                    if (editing?.id === l.id) {
                      return (
                        <tr key={l.id} className="editrow">
                          <td className="link">{p?.part_number}</td>
                          <td>{p?.description}</td>
                          <td><input list="finish-list-job" value={editing.finish || ''} onChange={ed('finish')} /></td>
                          <td className="num"><input type="number" min="1" inputMode="numeric" value={editing.quantity} onChange={ed('quantity')} style={{ width: 80 }} /></td>
                          <td className="num"><input type="number" step="0.001" inputMode="decimal" value={editing.customer_price} onChange={ed('customer_price')} style={{ width: 90 }} /></td>
                          <td><select value={editing.vendor_id || ''} onChange={ed('vendor_id')}><option value="">None</option>{data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></td>
                          <td className="num"><input type="number" step="0.001" inputMode="decimal" value={editing.vendor_price} onChange={ed('vendor_price')} style={{ width: 90 }} /></td>
                          <td className="num">{money((parseInt(editing.quantity) || 0) * num(editing.customer_price))}</td>
                          <td></td>
                          <td className="rowacts"><button className="btn primary small" onClick={saveLine}>Save</button><button className="btn secondary small" onClick={() => setEditing(null)}>Cancel</button></td>
                        </tr>
                      )
                    }
                    const amt = l.quantity * (l.customer_price || 0)
                    const m = amt - l.quantity * (l.vendor_price || 0)
                    return (
                      <tr key={l.id}>
                        <td><a className="link" onClick={() => openPanel({ type: 'part', id: l.part_id })}>{p?.part_number || '(deleted part)'}</a></td>
                        <td>{p?.description}</td>
                        <td>{l.finish || p?.finish || '—'}</td>
                        <td className="num">{l.quantity?.toLocaleString()}</td>
                        <td className="num">{unit(l.customer_price)}</td>
                        <td>{vendorById[l.vid]?.name || '—'}</td>
                        <td className="num">{unit(l.vendor_price)}</td>
                        <td className="num">{money(amt)}</td>
                        <td className="num" style={{ color: m < 0 ? 'var(--red)' : undefined }}>{money(m)}</td>
                        <td className="rowacts">
                          <button className="iconbtn" title="Edit line" onClick={() => setEditing({ ...l, customer_price: l.customer_price ?? '', vendor_price: l.vendor_price ?? '' })}><Icon name="edit" size={16} /></button>
                          <button className="iconbtn" title="Remove line" onClick={() => removeLine(l)}><Icon name="trash" size={16} /></button>
                        </td>
                      </tr>
                    )
                  })}
                  {!jobLines.length && <tr><td colSpan="10"><Empty>No parts on this job yet.</Empty></td></tr>}
                </tbody>
                {jobLines.length > 0 && <tfoot><tr><td colSpan="7" className="num">Totals</td><td className="num">{money(ct)}</td><td className="num">{money(margin)}</td><td></td></tr></tfoot>}
              </table>
            </div>
            <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => openPanel({ type: 'add-lines', jobId: job.id })}><Icon name="plus" size={16} /> Add parts</button>
          </>
        )}
        <div style={{ display: tab === 'photos' ? 'block' : 'none' }}>
          <Photos jobId={job.id} jobPartIds={[...new Set(jobLines.map(l => l.part_id))]} onCount={setPhotoCount} />
        </div>
        {tab === 'notes' && (
          <div>
            <div className="note" style={{ lineHeight: 1.6 }}>{job.notes || <span className="muted">No notes.</span>}</div>
            <button className="btn ghost" style={{ marginTop: 10, paddingLeft: 0 }} onClick={() => openPanel({ type: 'job-form', id: job.id })}><Icon name="edit" size={16} /> Edit notes</button>
          </div>
        )}
      </div>
      <div className="dfoot">
        <button className="btn ghost danger" onClick={remove}><Icon name="trash" size={16} /> Delete job</button>
      </div>
    </>
  )
}
