import { useState } from 'react'
import { api, useData } from '../lib/data'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, money, num, unit } from '../lib/format'
import { iso, parse, today } from '../lib/dates'

const paperDay = d => (d ? parse(d) : new Date()).toLocaleDateString('en-US')
import { addressLines, HotTag, Icon, Thumb, useUI } from './ui'

const DOCS = [
  { key: 'packing', title: 'Packing List', prices: false, to: 'Ship to' },
  { key: 'cert', title: 'Certificate of Conformance', prices: false, to: 'Customer', note: 'This certifies that the above parts have been processed according to specifications.' },
  { key: 'invoice', title: 'Invoice', prices: true, to: 'Bill to' },
]

function CompanyHead({ settings, title, sub }) {
  return (
    <div className="pdhead">
      <div>
        <div className="pdco">{settings.company_name || 'Long Island Finishing'}</div>
        <div className="pdaddr">
          {addressLines(settings).map(x => <div key={x}>{x}</div>)}
          {(settings.phone || settings.email) && <div>{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div>}
        </div>
      </div>
      <div style={{ textAlign: 'right' }}><div className="pdtitle">{title}</div>{sub}</div>
    </div>
  )
}

function AddressBox({ label, r }) {
  if (!r) return <div className="pdbox"><div className="pdlabel">{label}</div>—</div>
  return (
    <div className="pdbox">
      <div className="pdlabel">{label}</div>
      <b>{r.name}</b>
      {r.contact_name && <div>Attn: {r.contact_name}</div>}
      {addressLines(r).map(x => <div key={x}>{x}</div>)}
      {(r.phone || r.email) && <div>{[r.phone, r.email].filter(Boolean).join(' · ')}</div>}
    </div>
  )
}

/* Packing list, certificate, invoice (for the customer) */
function CustomerDoc({ doc, job, jobLines, date }) {
  const { customerById, partById, settings } = useData()
  const cust = customerById[job.customer_id]
  const total = jobLines.reduce((s, l) => s + custAmt(l), 0)
  return (
    <div className="printdoc">
      <CompanyHead settings={settings} title={doc.title} sub={<><div>Job {job.job_number}</div><div>{paperDay(date)}</div></>} />
      <div className="pdtwo">
        <AddressBox label={doc.to} r={cust} />
        <div className="pdbox"><div className="pdlabel">Reference</div><div>Customer PO: <b>{job.customer_po || '—'}</b></div><div>Our job #: <b>{job.job_number}</b></div></div>
      </div>
      <table className="pdtable">
        <thead><tr><th>Part</th><th>Finish</th><th className="num">Qty</th>{doc.prices && <><th className="num">Price</th><th className="num">Amount</th></>}</tr></thead>
        <tbody>
          {jobLines.map(l => {
            const p = partById[l.part_id]
            return (
              <tr key={l.id}>
                <td>{p?.part_number}</td><td>{l.finish || p?.finish || '—'}</td>
                <td className="num">{l.quantity?.toLocaleString()}</td>
                {doc.prices && <><td className="num">{l.price_type === 'lot' ? `Lot (${l.quantity?.toLocaleString()} pcs)` : unit(l.customer_price)}</td><td className="num">{money(custAmt(l))}</td></>}
              </tr>
            )
          })}
        </tbody>
        {doc.prices && <tfoot><tr><td colSpan="4" className="num">Total</td><td className="num">{money(total)}</td></tr></tfoot>}
      </table>
      {doc.note && <div className="pdnote">{doc.note}<div className="pdsign">Signed ______________________ &nbsp; Date __________</div></div>}
    </div>
  )
}

/* Job sheet: the whole job on one page for the shop (internal; prices optional) */
function JobSheet({ job, jobLines, prices, date }) {
  const { customerById, partById, vendorById, settings, mainPhotoByPart, pos } = useData()
  const cust = customerById[job.customer_id]
  const ct = jobLines.reduce((s, l) => s + custAmt(l), 0)
  const vt = jobLines.reduce((s, l) => s + vendAmt(l), 0)
  const d = x => (x ? paperDay(x) : '')
  return (
    <div className="printdoc jobsheet">
      <CompanyHead settings={settings} title="Job Sheet" sub={<><div>Job <b>{job.job_number}</b>{job.status === 'invoiced' ? ' · Invoiced' : ' · Open'}</div><div>{paperDay(date)}</div></>} />
      <div className="pdtwo">
        <AddressBox label="Customer" r={cust} />
        <div className="pdbox"><div className="pdlabel">Reference</div>
          <div>Customer PO: <b>{job.customer_po || '—'}</b></div>
          <div>Our job #: <b>{job.job_number}</b></div>
          <div>Received: {dateFmt(job.created_at)}</div>
          <div>Parts: {jobLines.length} lines · {jobLines.reduce((s, l) => s + (l.quantity || 0), 0).toLocaleString()} pcs</div>
        </div>
      </div>
      <table className="pdtable">
        <thead><tr><th style={{ width: 54 }}></th><th>Part</th><th>Finish</th><th className="num">Qty</th><th>Cust due</th><th>Vendor</th><th>Vendor due</th>
          {prices && <><th className="num">Cust price</th><th className="num">Amount</th><th className="num">Vendor cost</th><th className="num">Vendor amt</th></>}</tr></thead>
        <tbody>
          {jobLines.map(l => {
            const p = partById[l.part_id]
            const ph = mainPhotoByPart[l.part_id]
            const po = l.vendor_po_id && pos.find(x => x.id === l.vendor_po_id)
            return (
              <tr key={l.id}>
                <td>{ph && <img className="pdthumb" src={ph.storage_path} alt="" />}</td>
                <td><b>{p?.part_number}</b>{l.hot && <span className="pdhottag">HOT</span>}{p?.notes && <div className="pdpartnote">{p.notes}</div>}</td>
                <td>{l.finish || p?.finish || '—'}</td>
                <td className="num">{l.quantity?.toLocaleString()}</td>
                <td>{d(l.due_date || job.due_date)}</td>
                <td>{vendorById[l.vid]?.name || '—'}{po ? <div className="pdpartnote">PO {po.po_number}</div> : null}</td>
                <td>{d(l.vendor_due_date)}</td>
                {prices && <>
                  <td className="num">{l.price_type === 'lot' ? `Lot ${money(l.customer_price)}` : unit(l.customer_price)}</td>
                  <td className="num">{money(custAmt(l))}</td>
                  <td className="num">{l.cost_type === 'group' ? 'In lot' : l.cost_type === 'lot' ? `Lot ${money(l.vendor_price)}` : unit(l.vendor_price)}</td>
                  <td className="num">{money(vendAmt(l))}</td>
                </>}
              </tr>
            )
          })}
        </tbody>
        {prices && <tfoot><tr><td colSpan="8" className="num">Totals</td><td className="num">{money(ct)}</td><td></td><td className="num">{money(vt)}</td></tr>
          <tr><td colSpan="8" className="num">Margin</td><td className="num" colSpan="3">{money(ct - vt)}</td></tr></tfoot>}
      </table>
      {job.notes && <div className="pdnote"><b>Job notes:</b> {job.notes}</div>}
    </div>
  )
}

export default function PrintPanel({ jobId, sheet, onClose }) {
  const { jobById, lines, reload } = useData()
  const { toast } = useUI()
  const [pick, setPick] = useState(sheet ? { sheet: true, packing: false, cert: false, invoice: false } : { sheet: false, packing: true, cert: true, invoice: true })
  const [sheetPrices, setSheetPrices] = useState(true)
  const job = jobById[jobId]
  const [date, setDate] = useState(job?.paper_date || today())
  if (!job) return null
  const jobLines = lines.filter(l => l.job_id === jobId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const chosen = DOCS.filter(d => pick[d.key])
  const any = chosen.length || pick.sheet

  const changeDate = async v => {
    if (!v) return
    setDate(v)
    try { await api.setPaperDate(job.id, v); await reload() } catch (e) { toast('Could not save the date: ' + e.message, 'error') }
  }
  const print = async () => {
    if (job.paper_date !== date) { try { await api.setPaperDate(job.id, date) } catch { /* the date still prints */ } }
    // Printing the invoice marks the job as invoiced (Reopen on the job undoes it)
    if (pick.invoice && job.status === 'open') {
      try { await api.setJobStatus(job.id, 'invoiced'); await reload(); toast(`Job ${job.job_number} marked as invoiced`) }
      catch (e) { toast('Could not mark invoiced: ' + e.message, 'error') }
    }
    setTimeout(() => window.print(), 50)
  }

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap">
        <div className="printtools">
          <b style={{ marginRight: 8 }}>Print job {job.job_number}</b>
          <label className="check"><input type="checkbox" checked={pick.sheet} onChange={e => setPick({ ...pick, sheet: e.target.checked })} /> Job sheet</label>
          {pick.sheet && <label className="check" style={{ marginLeft: -6 }}>(<input type="checkbox" checked={sheetPrices} onChange={e => setSheetPrices(e.target.checked)} /> with prices)</label>}
          {DOCS.map(d => (
            <label key={d.key} className="check"><input type="checkbox" checked={pick[d.key]} onChange={e => setPick({ ...pick, [d.key]: e.target.checked })} /> {d.title}</label>
          ))}
          <label className="check">Date on paperwork <input type="date" value={date} onChange={e => changeDate(e.target.value)} /></label>
          <div className="spacer" />
          {pick.invoice && job.status === 'open' && <span className="muted small">Printing marks the job invoiced</span>}
          <button className="btn primary" disabled={!any} onClick={print}><Icon name="print" size={16} /> Print</button>
          <button className="btn secondary" onClick={onClose}>Close</button>
        </div>
        {pick.sheet && <JobSheet job={job} jobLines={jobLines} prices={sheetPrices} date={date} />}
        {chosen.map(d => <CustomerDoc key={d.key} doc={d} job={job} jobLines={jobLines} date={date} />)}
      </div>
    </div>
  )
}

/* The printed vendor PO. Shows our job # on each line, never the customer's name or PO. */
function PoDoc({ poNum, vendor, rows, lot, total, settings, partById, mainPhotoByPart, jobById, status, date }) {
  const jobNums = [...new Set(rows.map(l => jobById[l.job_id]?.job_number).filter(Boolean))]
  return (
    <div className="printdoc">
      <CompanyHead settings={settings} title="Purchase Order" sub={<>
        <div className="pdponum">PO # {poNum || <span className="muted">assigned when created</span>}{status === 'void' && ' (VOID)'}</div>
        <div>{paperDay(date)}</div>
        {jobNums.length > 0 && <div>Our job{jobNums.length > 1 ? 's' : ''}: {jobNums.join(', ')}</div>}
      </>} />
      <div className="pdtwo">
        <AddressBox label="Vendor" r={vendor} />
        <div className="pdbox"><div className="pdlabel">Ship to / return to</div><b>{settings.company_name || 'Long Island Finishing'}</b>{addressLines(settings).map(x => <div key={x}>{x}</div>)}</div>
      </div>
      <table className="pdtable potable">
        <thead><tr><th style={{ width: 64 }}></th><th>Our job</th><th>Part</th><th>Finish</th><th className="num">Qty</th><th>Due</th><th className="num">Vendor Cost</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {rows.map(l => {
            const p = partById[l.part_id]
            const ph = mainPhotoByPart[l.part_id]
            const inLot = lot && (l.vendor_lot_id === lot.id || l.inLot)
            return (
              <tr key={l.id}>
                <td>{ph && <img className="pdthumb" src={ph.storage_path} alt="" />}</td>
                <td>{jobById[l.job_id]?.job_number}</td>
                <td><b>{p?.part_number}</b>{p?.notes && <div className="pdpartnote">{p.notes}</div>}</td>
                <td>{l.finish || p?.finish || '—'}</td>
                <td className="num">{l.quantity?.toLocaleString()}</td>
                <td>{l.vendor_due_date ? paperDay(l.vendor_due_date) : ''}</td>
                <td className="num">{inLot ? 'In lot' : l.cost_type === 'lot' ? `Lot (${l.quantity?.toLocaleString()} pcs)` : unit(l.vendor_price)}</td>
                <td className="num">{inLot ? '' : money(vendAmt(l))}</td>
              </tr>
            )
          })}
          {lot && (
            <tr className="pdlotrow">
              <td></td>
              <td colSpan="6">Lot charge for the parts marked “In lot”{lot.note ? ` (${lot.note})` : ''}</td>
              <td className="num">{money(lot.amount)}</td>
            </tr>
          )}
        </tbody>
        <tfoot><tr><td colSpan="7" className="num">PO total</td><td className="num">{money(total)}</td></tr></tfoot>
      </table>
    </div>
  )
}

/*
  Vendor PO screen.
  Without poId: build a new PO from any open lines going to this vendor (across jobs and customers), with an optional lot charge.
  With poId: view, print, edit the lot charge, or void an existing PO.
*/
export function VendorPoPanel({ jobId, vendorId, poId, onClose }) {
  const data = useData()
  const { jobs, jobById, lines, lots, vendors, vendorById, partById, customerById, mainPhotoByPart, pos, settings, reload } = data
  const { toast } = useUI()
  const [viewId, setViewId] = useState(poId || null)
  const job = jobId ? jobById[jobId] : null
  const unsent = l => !l.vendor_po_id && l.vid
  const startVendor = vendorId || (job && lines.find(l => l.job_id === jobId && unsent(l))?.vid) || (job && lines.find(l => l.job_id === jobId && l.vid)?.vid) || vendors[0]?.id || ''
  const [vid, setVid] = useState(startVendor)
  const [withInvoiced, setWithInvoiced] = useState(false)
  const [picked, setPicked] = useState(() => (job ? lines.filter(l => l.job_id === jobId && unsent(l) && l.vid === startVendor).map(l => l.id) : []))
  const [lotOn, setLotOn] = useState(false)
  const [lotAmt, setLotAmt] = useState('')
  const [lotNote, setLotNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [editLot, setEditLot] = useState(null)
  const [newPoDate, setNewPoDate] = useState(today())
  const poDateOf = po => po.po_date || iso(new Date(po.created_at))
  const changePoDate = async v => {
    if (!v || !viewId) return
    try { await api.setPoDate(viewId, v); await reload() } catch (e) { toast('Could not save the PO date: ' + e.message, 'error') }
  }

  /* ---------- viewing an existing PO ---------- */
  if (viewId) {
    const po = pos.find(p => p.id === viewId)
    if (!po) return null
    const rows = lines.filter(l => l.vendor_po_id === po.id).sort((a, b) => (jobById[a.job_id]?.job_number || '').localeCompare(jobById[b.job_id]?.job_number || '', undefined, { numeric: true }) || new Date(a.created_at) - new Date(b.created_at))
    const lot = lots.find(x => x.po_id === po.id)
    const total = rows.filter(l => !(lot && l.vendor_lot_id === lot.id)).reduce((s, l) => s + vendAmt(l), 0) + (lot ? Number(lot.amount) || 0 : 0)
    const voidIt = async () => {
      if (!confirm(`Void PO ${po.po_number}? Its ${rows.length} line(s) become available for a new PO${lot ? ', and the lot charge is removed' : ''}.`)) return
      try { await api.voidPo(po, rows.map(l => l.id), lot); await reload(); toast(`PO ${po.po_number} voided`) }
      catch (e) { toast('Could not void PO: ' + e.message, 'error') }
    }
    const saveLot = async () => {
      const amount = num(editLot.amount)
      const newTotal = total - (Number(lot.amount) || 0) + amount
      try { await api.updateLot(lot, { amount, note: editLot.note }, po.id, newTotal); await reload(); setEditLot(null); toast('Lot charge updated, job totals updated') }
      catch (e) { toast('Could not update lot: ' + e.message, 'error') }
    }
    return (
      <div className="overlay printoverlay" style={{ zIndex: 60 }}>
        <div className="printwrap">
          <div className="printtools">
            <b>PO {po.po_number}</b> <span className="muted">· {vendorById[po.vendor_id]?.name} · made {dateFmt(po.created_at)}</span>
            <label className="check">PO date <input type="date" value={poDateOf(po)} onChange={e => changePoDate(e.target.value)} /></label>
            {po.status === 'void' && <span className="voidtag">VOID</span>}
            <div className="spacer" />
            {lot && po.status !== 'void' && !editLot && <button className="btn secondary" onClick={() => setEditLot({ amount: lot.amount, note: lot.note || '' })}>Edit lot charge</button>}
            {po.status !== 'void' && <button className="btn secondary" onClick={voidIt}>Void PO</button>}
            <button className="btn primary" onClick={() => window.print()}><Icon name="print" size={16} /> Print</button>
            <button className="btn secondary" onClick={onClose}>Close</button>
          </div>
          {editLot && (
            <div className="printtools lotedit">
              <b>Lot charge</b>
              <input type="number" step="0.01" value={editLot.amount} onChange={e => setEditLot({ ...editLot, amount: e.target.value })} />
              <input value={editLot.note} onChange={e => setEditLot({ ...editLot, note: e.target.value })} placeholder="Note (prints on PO)" />
              <button className="btn primary small" onClick={saveLot}>Save</button>
              <button className="btn secondary small" onClick={() => setEditLot(null)}>Cancel</button>
              <span className="muted small">Each job’s share updates automatically.</span>
            </div>
          )}
          {lot && <LotShares rows={rows} lot={lot} jobById={jobById} />}
          <PoDoc date={poDateOf(po)} poNum={po.po_number} status={po.status} vendor={vendorById[po.vendor_id]} rows={rows} lot={lot} total={total} settings={settings} partById={partById} mainPhotoByPart={mainPhotoByPart} jobById={jobById} />
        </div>
      </div>
    )
  }

  /* ---------- building a new PO ---------- */
  const candidates = lines.filter(l => unsent(l) && l.vid === vid && jobById[l.job_id] && (withInvoiced || jobById[l.job_id].status === 'open'))
  const byJob = {}
  candidates.forEach(l => (byJob[l.job_id] ??= []).push(l))
  const jobOrder = Object.keys(byJob).sort((a, b) => new Date(jobById[a].created_at) - new Date(jobById[b].created_at))
  const chosen = candidates.filter(l => picked.includes(l.id))
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const toggleJob = jid => {
    const ids = byJob[jid].map(l => l.id)
    const all = ids.every(id => picked.includes(id))
    setPicked(p => (all ? p.filter(x => !ids.includes(x)) : [...new Set([...p, ...ids])]))
  }
  const lot = lotOn ? { id: '__new', amount: num(lotAmt), note: lotNote } : null
  const previewRows = chosen.map(l => ({ ...l, inLot: !!lot }))
  const total = lot ? lot.amount : chosen.reduce((s, l) => s + vendAmt(l), 0)
  const normal = chosen.reduce((s, l) => s + vendAmt(l), 0)

  const create = async () => {
    setBusy(true)
    try {
      const snapshot = chosen.map(l => ({ job: jobById[l.job_id]?.job_number, part: partById[l.part_id]?.part_number, qty: l.quantity, finish: l.finish || partById[l.part_id]?.finish, cost_type: lot ? 'group' : l.cost_type, vendor_price: l.vendor_price, hot: l.hot }))
      const po = await api.createPo({ vendorId: vid, lineIds: chosen.map(l => l.id), lot: lot ? { amount: lot.amount, note: lotNote } : null, total, snapshot, poDate: newPoDate })
      await reload()
      toast(`PO ${po.po_number} created`)
      setViewId(po.id)
      setTimeout(() => window.print(), 150)
    } catch (e) { toast('Could not create PO: ' + e.message, 'error') }
    setBusy(false)
  }

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap wide">
        <div className="printtools">
          <b>New vendor PO</b>
          <select value={vid} onChange={e => { setVid(e.target.value); setPicked([]) }}>
            {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <label className="check">PO date <input type="date" value={newPoDate} onChange={e => e.target.value && setNewPoDate(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={withInvoiced} onChange={e => setWithInvoiced(e.target.checked)} /> Include invoiced jobs</label>
          <div className="spacer" />
          <button className="btn primary" disabled={!chosen.length || busy || (lotOn && lotAmt === '')} onClick={create}><Icon name="print" size={16} /> {busy ? 'Creating…' : `Create PO & print (${chosen.length})`}</button>
          <button className="btn secondary" onClick={onClose}>Close</button>
        </div>

        <div className="pobuilder">
          <div className="pbhead">
            <div><b>Parts going to {vendorById[vid]?.name || '—'}</b> <span className="muted">not on a PO yet · check the ones you’re sending</span></div>
          </div>
          {jobOrder.map(jid => {
            const j = jobById[jid]
            const ids = byJob[jid].map(l => l.id)
            const all = ids.every(id => picked.includes(id))
            return (
              <div key={jid} className="pbjob">
                <label className="pbjobhead">
                  <input type="checkbox" checked={all} onChange={() => toggleJob(jid)} />
                  <b>Job {j.job_number}</b> <span className="muted">· {customerById[j.customer_id]?.name || 'No customer'} · PO {j.customer_po || 'none'} · {dateFmt(j.created_at)}</span>
                  {j.status !== 'open' && <span className="pill invoiced" style={{ marginLeft: 6 }}>invoiced</span>}
                </label>
                {byJob[jid].map(l => {
                  const p = partById[l.part_id]
                  return (
                    <label key={l.id} className={'pickrow' + (picked.includes(l.id) ? ' on' : '')}>
                      <input type="checkbox" checked={picked.includes(l.id)} onChange={() => toggle(l.id)} />
                      <Thumb photo={mainPhotoByPart[l.part_id]} size={32} />
                      <div style={{ flex: 1 }}>
                        <b>{p?.part_number}</b> {l.hot && <HotTag />} <span className="muted">· {l.quantity?.toLocaleString()} pcs · {l.finish || p?.finish || 'no finish'}</span>
                      </div>
                      <div className="num">{l.cost_type === 'lot' ? <>Lot <span className="vc">{money(l.vendor_price)}</span></> : <><span className="vc">{unit(l.vendor_price)}</span> ea</>} <span className="muted">= <span className="vc">{money(vendAmt(l))}</span></span></div>
                    </label>
                  )
                })}
              </div>
            )
          })}
          {!jobOrder.length && <div className="emptyrow">No open parts waiting to go to this vendor.</div>}

          <div className={'pblot' + (lotOn ? ' on' : '')}>
            <label className="check"><input type="checkbox" checked={lotOn} onChange={e => setLotOn(e.target.checked)} /> <b>Charge the checked parts as one lot</b></label>
            {lotOn && (
              <>
                <input type="number" step="0.01" inputMode="decimal" value={lotAmt} onChange={e => setLotAmt(e.target.value)} placeholder="Lot charge $" />
                <input value={lotNote} onChange={e => setLotNote(e.target.value)} placeholder="Note (prints on PO)" style={{ flex: 1 }} />
                {chosen.length > 0 && lotAmt !== '' && <span className="muted small">Normal cost would be {money(normal)}</span>}
              </>
            )}
          </div>
          {lotOn && chosen.length > 0 && lotAmt !== '' && <LotShares rows={chosen} lot={{ amount: num(lotAmt) }} jobById={jobById} preview />}
        </div>

        <PoDoc date={newPoDate} poNum={null} vendor={vendorById[vid]} rows={previewRows} lot={lot} total={total} settings={settings} partById={partById} mainPhotoByPart={mainPhotoByPart} jobById={jobById} />
      </div>
    </div>
  )
}

/* How a lot charge is split across jobs: by each line's normal Vendor Cost (or pieces if no costs) */
function LotShares({ rows, lot, jobById, preview }) {
  const w = rows.reduce((s, l) => s + (l.quantity || 0) * (Number(l.vendor_price) || 0), 0)
  const q = rows.reduce((s, l) => s + (l.quantity || 0), 0)
  const by = {}
  rows.forEach(l => {
    const share = (Number(lot.amount) || 0) * (w > 0 ? ((l.quantity || 0) * (Number(l.vendor_price) || 0)) / w : q ? (l.quantity || 0) / q : 0)
    by[l.job_id] = (by[l.job_id] || 0) + share
  })
  return (
    <div className="printtools shares">
      <b>{preview ? 'Lot split by job' : 'Lot charge split'}</b>
      {Object.entries(by).map(([jid, v]) => <span key={jid}>Job {jobById[jid]?.job_number}: <b>{money(v)}</b></span>)}
      <span className="muted small">{w > 0 ? 'by normal Vendor Cost' : 'by piece count'}</span>
    </div>
  )
}
