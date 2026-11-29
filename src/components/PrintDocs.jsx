import { useState } from 'react'
import { api, useData } from '../lib/data'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, money, unit } from '../lib/format'
import { addressLines, Icon, useUI } from './ui'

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
function CustomerDoc({ doc, job, jobLines }) {
  const { customerById, partById, settings } = useData()
  const cust = customerById[job.customer_id]
  const total = jobLines.reduce((s, l) => s + custAmt(l), 0)
  return (
    <div className="printdoc">
      <CompanyHead settings={settings} title={doc.title} sub={<><div>Job {job.job_number}</div><div>{new Date().toLocaleDateString('en-US')}</div></>} />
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

export default function PrintPanel({ jobId, onClose }) {
  const { jobById, lines, reload } = useData()
  const { toast } = useUI()
  const [pick, setPick] = useState({ packing: true, cert: true, invoice: true })
  const job = jobById[jobId]
  if (!job) return null
  const jobLines = lines.filter(l => l.job_id === jobId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const chosen = DOCS.filter(d => pick[d.key])

  const print = async () => {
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
          {DOCS.map(d => (
            <label key={d.key} className="check"><input type="checkbox" checked={pick[d.key]} onChange={e => setPick({ ...pick, [d.key]: e.target.checked })} /> {d.title}</label>
          ))}
          <div className="spacer" />
          {pick.invoice && job.status === 'open' && <span className="muted small">Printing marks the job invoiced</span>}
          <button className="btn primary" disabled={!chosen.length} onClick={print}><Icon name="print" size={16} /> Print</button>
          <button className="btn secondary" onClick={onClose}>Close</button>
        </div>
        {chosen.map(d => <CustomerDoc key={d.key} doc={d} job={job} jobLines={jobLines} />)}
      </div>
    </div>
  )
}

/* Vendor PO: one per vendor per job. Never shows the customer's name or PO. */
export function VendorPoPanel({ jobId, vendorId, poId, onClose }) {
  const { jobById, lines, lots, vendors, vendorById, partById, mainPhotoByPart, pos, settings, reload } = useData()
  const { toast } = useUI()
  const job = jobById[jobId]
  const jobLines = lines.filter(l => l.job_id === jobId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const jobLots = lots.filter(x => x.job_id === jobId)
  const vendorIds = [...new Set([...jobLines.map(l => l.vid), ...jobLots.map(x => x.vendor_id)].filter(Boolean))]
  const [vid, setVid] = useState(vendorId || vendorIds[0] || '')
  const [poNum, setPoNum] = useState(poId ? pos.find(p => p.id === poId)?.po_number : null)
  const [busy, setBusy] = useState(false)
  if (!job) return null

  const vLines = jobLines.filter(l => l.vid === vid)
  const vLots = jobLots.filter(x => x.vendor_id === vid)
  const total = vLines.reduce((s, l) => s + vendAmt(l), 0) + vLots.reduce((s, x) => s + (Number(x.amount) || 0), 0)
  const earlier = pos.filter(p => p.job_id === jobId && p.vendor_id === vid)
  const lotNo = Object.fromEntries(jobLots.map((x, i) => [x.id, String.fromCharCode(65 + i)]))
  const vendor = vendorById[vid]

  const printNew = async () => {
    setBusy(true)
    try {
      const snapshot = vLines.map(l => ({ part: partById[l.part_id]?.part_number, qty: l.quantity, finish: l.finish || partById[l.part_id]?.finish, cost_type: l.cost_type, vendor_price: l.vendor_price, hot: l.hot }))
      const po = await api.createVendorPo({ job_id: jobId, vendor_id: vid, total, lines: { lines: snapshot, lots: vLots.map(x => ({ amount: x.amount, note: x.note })) } })
      setPoNum(po.po_number)
      await reload()
      toast(`PO ${po.po_number} created`)
      setTimeout(() => window.print(), 80)
    } catch (e) { toast('Could not create PO: ' + e.message, 'error') }
    setBusy(false)
  }

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap">
        <div className="printtools">
          <b>Vendor PO · Job {job.job_number}</b>
          <select value={vid} onChange={e => { setVid(e.target.value); setPoNum(null) }}>
            {vendorIds.map(id => <option key={id} value={id}>{vendorById[id]?.name}</option>)}
            {!vendorIds.length && vendors.length === 0 && <option value="">No vendors</option>}
          </select>
          {earlier.length > 0 && (
            <select value={poNum || ''} onChange={e => setPoNum(e.target.value ? Number(e.target.value) : null)} title="Reprint an earlier PO">
              <option value="">New PO number</option>
              {earlier.map(p => <option key={p.id} value={p.po_number}>Reprint PO {p.po_number} ({dateFmt(p.created_at)})</option>)}
            </select>
          )}
          <div className="spacer" />
          {poNum
            ? <button className="btn primary" onClick={() => window.print()}><Icon name="print" size={16} /> Print PO {poNum}</button>
            : <button className="btn primary" disabled={!vid || busy || (!vLines.length && !vLots.length)} onClick={printNew}><Icon name="print" size={16} /> {busy ? 'Creating…' : 'Create PO & print'}</button>}
          <button className="btn secondary" onClick={onClose}>Close</button>
        </div>
        <div className="printdoc">
          <CompanyHead settings={settings} title="Purchase Order" sub={<><div className="pdponum">PO # {poNum || <span className="muted">assigned when printed</span>}</div><div>{new Date().toLocaleDateString('en-US')}</div><div>Our job #: {job.job_number}</div></>} />
          <div className="pdtwo">
            <AddressBox label="Vendor" r={vendor} />
            <div className="pdbox"><div className="pdlabel">Ship to / return to</div><b>{settings.company_name || 'Long Island Finishing'}</b>{addressLines(settings).map(x => <div key={x}>{x}</div>)}</div>
          </div>
          {vLines.some(l => l.hot) && <div className="pdhot">HOT: parts marked HOT are a rush. Please process first.</div>}
          <table className="pdtable potable">
            <thead><tr><th style={{ width: 64 }}></th><th>Part</th><th>Finish</th><th className="num">Qty</th><th className="num">Cost</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {vLines.map(l => {
                const p = partById[l.part_id]
                const ph = mainPhotoByPart[l.part_id]
                return (
                  <tr key={l.id} className={l.hot ? 'pdhotrow' : ''}>
                    <td>{ph && <img className="pdthumb" src={ph.storage_path} alt="" />}</td>
                    <td><b>{p?.part_number}</b>{l.hot && <span className="pdhottag">HOT</span>}{p?.notes && <div className="pdpartnote">{p.notes}</div>}</td>
                    <td>{l.finish || p?.finish || '—'}</td>
                    <td className="num">{l.quantity?.toLocaleString()}</td>
                    <td className="num">{l.cost_type === 'group' ? `Lot ${lotNo[l.vendor_lot_id]}` : l.cost_type === 'lot' ? `Lot (${l.quantity?.toLocaleString()} pcs)` : unit(l.vendor_price)}</td>
                    <td className="num">{l.cost_type === 'group' ? '' : money(vendAmt(l))}</td>
                  </tr>
                )
              })}
              {vLots.map(x => (
                <tr key={x.id} className="pdlotrow">
                  <td></td>
                  <td colSpan="4">Lot {lotNo[x.id]} charge: {jobLines.filter(l => l.vendor_lot_id === x.id).map(l => partById[l.part_id]?.part_number).join(', ')}{x.note ? ` (${x.note})` : ''}</td>
                  <td className="num">{money(x.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan="5" className="num">PO total</td><td className="num">{money(total)}</td></tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}
