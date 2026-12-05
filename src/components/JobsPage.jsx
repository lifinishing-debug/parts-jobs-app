import { partNo } from '../lib/partno'
import { useEffect, useMemo, useState } from 'react'
import { api, useData } from '../lib/data'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, matches, money, money0, pct, unit } from '../lib/format'
import { DueButton } from './DatePicker'
import { Empty, HelpButton, HotTag, IssueTag, Icon, Pill, Stat, Thumb, useUI } from './ui'

export default function JobsPage({ selectedId, setSelectedId, filter, setFilter }) {
  const { jobs, customerById, lines, partById, hotJobs } = useData()
  const { openPanel } = useUI()
  const [q, setQ] = useState('')

  const list = useMemo(() => jobs.filter(j => {
    if (filter === 'hot') { if (!(hotJobs.has(j.id) && j.status === 'open')) return false }
    else if (filter !== 'all' && j.status !== filter) return false
    const partNums = lines.filter(l => l.job_id === j.id).map(l => partById[l.part_id]?.part_number).join(' ')
    return matches(q, j.job_number, j.customer_po, customerById[j.customer_id]?.name, partNums, j.notes)
  }), [jobs, filter, q, lines, partById, customerById, hotJobs])

  // Pick the first job when nothing is selected (wide screens only)
  useEffect(() => {
    if (!selectedId && list.length && window.innerWidth > 1300) setSelectedId(list[0].id)
  }, [selectedId, list, setSelectedId])

  const selected = jobs.find(j => j.id === selectedId)

  return (
    <>
      <div className="pagehead">
        <h1>Jobs</h1><div className="spacer" />
        <HelpButton title="Jobs help">
          <p>• Pick a job on the left to see its lines. Click a line to edit it, including its due date. The flame marks a line HOT everywhere, including the Calendar.</p>
          <p>• Amount is the customer total for the line; Vendor Amt is what the vendor charges for it.</p>
          <p>• Each line has a <b>Cust</b> due date and a <b>Vend</b> due date. Click either one to pick a date. The vendor due date prints on the vendor PO.</p>
          <p>• Blue numbers are the customer’s price and amount, red numbers are what the vendor charges, green is your margin.</p>
          <p>• <b>Job sheet</b> prints the whole job for the shop: photos, due dates, vendors, PO numbers and prices.</p>
          <p>• <b>Customer paperwork</b> is the invoice, packing list and cert: email them to the customer, print them, or download PDFs. Emailing, printing or downloading the invoice marks the job invoiced.</p><p>• <b>Job sheet</b> is for the shop only: print or download.</p>
          <p>• New lines also show up in Unassigned on the Calendar.</p>
        </HelpButton>
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form' })}><Icon name="plus" size={16} /> New job</button>
      </div>
      <div className={'split' + (selected ? ' hasdetail' : '')}>
        <div className="card listcard">
          <div className="listtools">
            <select value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="open">Open</option><option value="hot">HOT (open)</option><option value="invoiced">Invoiced</option><option value="all">All</option>
            </select>
            <input placeholder="Filter by job #, PO, customer, part #" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="listcount">{list.length} {list.length === 1 ? 'job' : 'jobs'}</div>
          <div className="joblist">
            {list.map(j => {
              const hot = hotJobs.has(j.id) && j.status === 'open'
              return (
                <div key={j.id} className={'jobrow' + (j.id === selectedId ? ' sel' : '')} onClick={() => setSelectedId(j.id)}>
                  <div className="l">
                    <div className="num">{j.job_number} {hot && <HotTag />}</div>
                    <div className="po">PO {j.customer_po || 'none'} · {dateFmt(j.created_at)}</div>
                    <div className="cust">{customerById[j.customer_id]?.name || 'No customer'}</div>
                  </div>
                  <div className="r">
                    <div className="money">{money0(j.customer_total)}</div>
                    <Pill status={j.status} />
                  </div>
                </div>
              )
            })}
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
  const { customerById, vendorById, partById, jobById, lines, lots, pos, mainPhotoByPart, reload } = data
  const { openPanel, toast } = useUI()
  const [tab, setTab] = useState('parts')
  const jobLines = lines.filter(l => l.job_id === job.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const jobLots = lots.filter(x => jobLines.some(l => l.vendor_lot_id === x.id))
  const poById = Object.fromEntries(pos.map(p => [p.id, p]))
  const cust = customerById[job.customer_id]
  const ct = job.customer_total || 0, vt = job.vendor_total || 0
  const margin = ct - vt
  const hasVendors = jobLines.some(l => l.vid)

  const run = async (fn, msg) => {
    try { await fn(); await reload(); if (msg) toast(msg) }
    catch (e) { toast('Something went wrong: ' + e.message, 'error') }
  }
  const setStatus = status => run(() => api.setJobStatus(job.id, status), status === 'invoiced' ? 'Job marked as invoiced' : 'Job reopened')
  const remove = async () => {
    if (!confirm(`Delete job ${job.job_number} and its ${jobLines.length} part line(s)? This can’t be undone.`)) return
    try { await api.deleteJob(job.id); await reload(); toast('Job deleted'); onBack() }
    catch (e) { toast('Could not delete job: ' + e.message, 'error') }
  }
  const removeLine = l => {
    if (!confirm(`Remove ${partNo(partById[l.part_id]) || 'this part'} from the job?`)) return
    run(() => api.deleteLine(l.id), 'Line removed, totals updated')
  }
  const priceText = l => (l.price_type === 'lot' ? <>Lot <b className="cc">{money(l.customer_price)}</b></> : <span className="cc">{unit(l.customer_price)}</span>)
  const costText = l => (l.cost_type === 'group' ? <span className="lottag">In lot</span> : l.cost_type === 'lot' ? <>Lot <span className="vc">{money(l.vendor_price)}</span></> : <span className="vc">{unit(l.vendor_price)}</span>)

  return (
    <>
      <div className="dhead">
        <button className="iconbtn backbtn" onClick={onBack} aria-label="Back to list"><Icon name="back" /></button>
        <div style={{ minWidth: 0 }}>
          <h2>Job {job.job_number} <Pill status={job.status} /> {jobLines.some(l => l.hot) && <HotTag />} {jobLines.some(l => l.issue) && <IssueTag />}</h2>
          <div className="sub">
            {cust ? <a className="link" onClick={() => openPanel({ type: 'customer', id: cust.id })}>{cust.name}</a> : 'No customer'} · PO {job.customer_po || 'none'} · Created {dateFmt(job.created_at)}
          </div>
        </div>
        <div className="acts">
          <button className="btn secondary" onClick={() => openPanel({ type: 'job-form', id: job.id })}><Icon name="edit" size={16} /> Edit</button>
          <button className="btn secondary" title="Print the whole job for the shop" onClick={() => openPanel({ type: 'print', jobId: job.id, sheet: true })}><Icon name="jobs" size={16} /> Job sheet</button>
          <button className="btn secondary" title="Invoice, packing list and certificate: email, print or download" onClick={() => openPanel({ type: 'print', jobId: job.id })}><Icon name="mail" size={16} /> Customer paperwork</button>
          <button className="btn secondary" disabled={!hasVendors} title={hasVendors ? '' : 'Set a vendor on the parts first'} onClick={() => openPanel({ type: 'vendor-po', jobId: job.id })}><Icon name="file" size={16} /> Vendor PO</button>
          {job.status === 'open'
            ? <button className="btn primary" onClick={() => setStatus('invoiced')}>Mark as invoiced</button>
            : <button className="btn secondary" onClick={() => setStatus('open')}>Reopen</button>}
        </div>
      </div>

      <div className="stats four">
        <Stat k="Cust Total" v={money(ct)} color="var(--cust)" />
        <Stat k="Vendor Total" v={money(vt)} color="var(--vend)" />
        <Stat k="Margin" v={money(margin)} color="var(--marg)" />
        <Stat k="Margin %" v={pct(margin, ct) + '%'} />
      </div>

      <div className="tabs">
        <div className={'tab' + (tab === 'parts' ? ' active' : '')} onClick={() => setTab('parts')}>Parts ({jobLines.length})</div>
        <div className={'tab' + (tab === 'notes' ? ' active' : '')} onClick={() => setTab('notes')}>Job notes{job.notes ? ' •' : ''}</div>
      </div>

      <div className="tabbody">
        {tab === 'parts' && (
          <>
            <div className="tablewrap">
              <table className="grid jobgrid">
                <colgroup><col style={{ width: '19%' }} /><col style={{ width: '13%' }} /><col style={{ width: '6%' }} /><col style={{ width: '8%' }} /><col style={{ width: '9%' }} /><col style={{ width: '12%' }} /><col style={{ width: '8%' }} /><col style={{ width: '9%' }} /><col style={{ width: '8%' }} /><col style={{ width: 62 }} /></colgroup>
                <thead><tr><th>Part #</th><th>Finish</th><th className="num">Qty</th><th className="num">Cust Price</th><th className="num">Amount</th><th>Vendor</th><th className="num">Vendor Cost</th><th className="num">Vendor Amt</th><th className="num">Margin</th><th></th></tr></thead>
                <tbody>
                  {jobLines.map(l => {
                    const p = partById[l.part_id]
                    const grouped = l.cost_type === 'group'
                    return (
                      <tr key={l.id} className="click" title="Click to edit this line" onClick={() => openPanel({ type: 'edit-line', lineId: l.id })}>
                        <td>
                          <span className="partcell">
                            <Thumb photo={mainPhotoByPart[l.part_id]} size={32} onClick={e => { e.stopPropagation(); openPanel({ type: 'part', id: l.part_id }) }} />
                            <span>
                              <a className="link" onClick={e => { e.stopPropagation(); openPanel({ type: 'part', id: l.part_id }) }}>{partNo(p) || '(deleted part)'}</a> {l.hot && <HotTag />} {l.issue && <IssueTag />}
                              <div className="duerow">
                                <DueButton label="Cust" title="Customer due date" value={l.due_date || job.due_date || null} empty="+ due" onChange={v => run(() => api.updateLine(l.id, { due_date: v }), v ? 'Customer due date set' : 'Customer due date cleared')} />
                                <DueButton label="Vend" title="Vendor due date (prints on the vendor PO)" className="vend" value={l.vendor_due_date || null} empty="+ due" onChange={v => run(() => api.updateLine(l.id, { vendor_due_date: v }), v ? 'Vendor due date set' : 'Vendor due date cleared')} />
                              </div>
                              {p?.notes && <div className="muted small clip" title={p.notes}>{p.notes}</div>}
                            </span>
                          </span>
                        </td>
                        <td>{l.finish || p?.finish || '—'}</td>
                        <td className="num">{l.quantity?.toLocaleString()}</td>
                        <td className="num">{priceText(l)}</td>
                        <td className="num cc">{money(custAmt(l))}</td>
                        <td>{vendorById[l.vid]?.name || '—'}{l.vendor_po_id && poById[l.vendor_po_id] && <div><a className="potag" onClick={e => { e.stopPropagation(); openPanel({ type: 'vendor-po', poId: l.vendor_po_id }) }}>On PO {poById[l.vendor_po_id].po_number}</a></div>}</td>
                        <td className="num">{costText(l)}</td>
                        <td className="num">{grouped ? <span className="muted">in lot</span> : <span className="vc">{money(vendAmt(l))}</span>}</td>
                        <td className="num mc">{grouped ? <span className="muted">see lot</span> : money(custAmt(l) - vendAmt(l))}</td>
                        <td className="rowacts" onClick={e => e.stopPropagation()}>
                          <button className={'iconbtn issuebtn' + (l.issue ? ' on' : '')} title={l.issue ? 'Clear issue' : 'Mark issue'} onClick={() => run(() => api.updateLine(l.id, { issue: !l.issue }), l.issue ? 'Issue cleared' : 'Marked as an issue')}>Issue</button>
                          <button className={'iconbtn hotbtn' + (l.hot ? ' on' : '')} title={l.hot ? 'Remove HOT' : 'Mark HOT'} onClick={() => run(() => api.updateLine(l.id, { hot: !l.hot }), l.hot ? 'No longer HOT' : 'Marked HOT')}><Icon name="flame" size={16} /></button>
                          <button className="iconbtn" title="Remove line" onClick={() => removeLine(l)}><Icon name="trash" size={16} /></button>
                        </td>
                      </tr>
                    )
                  })}
                  {jobLots.map(x => {
                    const all = lines.filter(l => l.vendor_lot_id === x.id)
                    const mine = all.filter(l => l.job_id === job.id)
                    const share = mine.reduce((t, l) => t + (Number(l.share) || 0), 0)
                    const others = [...new Set(all.filter(l => l.job_id !== job.id).map(l => jobById[l.job_id]?.job_number))].filter(Boolean)
                    const po = pos.find(p => p.id === x.po_id)
                    return (
                      <tr key={x.id} className="lotrow click" title="Open the PO" onClick={() => po && openPanel({ type: 'vendor-po', poId: po.id })}>
                        <td colSpan="5"><span className="lottag">Lot{po ? ` · PO ${po.po_number}` : ''}</span> <span className="vc">{money(x.amount)}</span> lot charge{others.length ? `, shared with job ${others.join(', ')}` : ''}{x.note ? ` · ${x.note}` : ''}</td>
                        <td>{vendorById[x.vendor_id]?.name || '—'}</td>
                        <td className="num">—</td>
                        <td className="num"><b className="vc">{money(share)}</b><div className="muted small">this job’s share</div></td>
                        <td className="num mc">{money(mine.reduce((t, l) => t + custAmt(l), 0) - share)}</td>
                        <td></td>
                      </tr>
                    )
                  })}
                  {!jobLines.length && <tr><td colSpan="10"><Empty>No parts on this job yet.</Empty></td></tr>}
                </tbody>
                {jobLines.length > 0 && <tfoot><tr><td colSpan="4" className="num">Totals</td><td className="num cc">{money(ct)}</td><td colSpan="2"></td><td className="num vc">{money(vt)}</td><td className="num mc">{money(margin)}</td><td></td></tr></tfoot>}
              </table>
            </div>
            <div className="belowtable">
              <button className="btn ghost" onClick={() => openPanel({ type: 'add-lines', jobId: job.id })}><Icon name="plus" size={16} /> Add parts</button>
              <span className="muted small" style={{ alignSelf: 'center', marginLeft: 'auto' }}>Click a line to edit it</span>
            </div>
          </>
        )}
        {tab === 'notes' && (
          <div>
            <div className="note" style={{ lineHeight: 1.6 }}>{job.notes || <span className="muted">No job notes. Part notes are on each part.</span>}</div>
            <button className="btn ghost" style={{ marginTop: 10, paddingLeft: 0 }} onClick={() => openPanel({ type: 'job-form', id: job.id })}><Icon name="edit" size={16} /> Edit job notes</button>
          </div>
        )}
      </div>
      <div className="dfoot">
        <span className="muted small">Last updated {dateFmt(job.updated_at)}</span>
        <div className="spacer" />
        <button className="btn ghost danger" onClick={remove}><Icon name="trash" size={16} /> Delete job</button>
      </div>
    </>
  )
}
