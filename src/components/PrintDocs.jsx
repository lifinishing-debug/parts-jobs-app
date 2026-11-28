import { useState } from 'react'
import { useData } from '../lib/data'
import { money, unit } from '../lib/format'
import { Icon } from './ui'

const DOCS = [
  { key: 'packing', title: 'Packing List', prices: false },
  { key: 'cert', title: 'Certificate of Conformance', prices: false, note: 'This certifies that the above parts have been processed according to specifications.' },
  { key: 'invoice', title: 'Invoice', prices: true },
]

function Doc({ doc, job, jobLines }) {
  const { customerById, partById } = useData()
  const total = jobLines.reduce((s, l) => s + l.quantity * (l.customer_price || 0), 0)
  return (
    <div className="printdoc">
      <div className="pdhead">
        <div><div className="pdco">Long Island Finishing</div></div>
        <div style={{ textAlign: 'right' }}><div className="pdtitle">{doc.title}</div><div>Job {job.job_number}</div></div>
      </div>
      <div className="pdmeta">
        <div><b>Customer:</b> {customerById[job.customer_id]?.name || '—'}</div>
        <div><b>Customer PO:</b> {job.customer_po || '—'}</div>
        <div><b>Date:</b> {new Date().toLocaleDateString('en-US')}</div>
      </div>
      <table className="pdtable">
        <thead><tr><th>Part</th><th>Description</th><th>Finish</th><th className="num">Qty</th>{doc.prices && <><th className="num">Price</th><th className="num">Amount</th></>}</tr></thead>
        <tbody>
          {jobLines.map(l => {
            const p = partById[l.part_id]
            return (
              <tr key={l.id}>
                <td>{p?.part_number}</td><td>{p?.description}</td><td>{l.finish || p?.finish || '—'}</td><td className="num">{l.quantity?.toLocaleString()}</td>
                {doc.prices && <><td className="num">{unit(l.customer_price)}</td><td className="num">{money(l.quantity * (l.customer_price || 0))}</td></>}
              </tr>
            )
          })}
        </tbody>
        {doc.prices && <tfoot><tr><td colSpan="5" className="num">Total</td><td className="num">{money(total)}</td></tr></tfoot>}
      </table>
      {doc.note && <div className="pdnote">{doc.note}<div className="pdsign">Signed ______________________ &nbsp; Date __________</div></div>}
    </div>
  )
}

export default function PrintPanel({ jobId, onClose }) {
  const { jobById, lines } = useData()
  const [pick, setPick] = useState({ packing: true, cert: true, invoice: true })
  const job = jobById[jobId]
  if (!job) return null
  const jobLines = lines.filter(l => l.job_id === jobId)
  const chosen = DOCS.filter(d => pick[d.key])

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap">
        <div className="printtools">
          <b style={{ marginRight: 8 }}>Print job {job.job_number}</b>
          {DOCS.map(d => (
            <label key={d.key} className="check"><input type="checkbox" checked={pick[d.key]} onChange={e => setPick({ ...pick, [d.key]: e.target.checked })} /> {d.title}</label>
          ))}
          <div className="spacer" />
          <button className="btn primary" disabled={!chosen.length} onClick={() => window.print()}><Icon name="print" size={16} /> Print</button>
          <button className="btn secondary" onClick={onClose}>Close</button>
        </div>
        {chosen.map(d => <Doc key={d.key} doc={d} job={job} jobLines={jobLines} />)}
      </div>
    </div>
  )
}
