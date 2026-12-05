import EmailWindow, { downloadPdf, SentStatus } from './EmailWindow'
import { partNo } from '../lib/partno'
import { useState } from 'react'
import { api, useData } from '../lib/data'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, money, num, unit } from '../lib/format'
import { iso, parse, today } from '../lib/dates'

const paperDay = d => (d ? parse(d) : new Date()).toLocaleDateString('en-US')
import { addressLines, HotTag, Icon, Thumb, useUI, VendorOptions } from './ui'

const DOCS = [
  { key: 'packing', title: 'Packing List', to: 'Ship to' },
  { key: 'cert', title: 'Certificate of Conformance', to: 'Customer' },
  { key: 'invoice', title: 'Invoice', to: 'Bill to' },
]
export const CERT_TEXT = 'We hereby certify that all work is to all specification and all purchase order requirements.'

/* Letterhead: logo + our address on the left, the document title and its numbers on the right */
function CompanyHead({ settings, title, meta = [], sub }) {
  return (
    <>
      <div className="pdhead2">
        <div className="pdbrand">
          <img className="pdlogo" src="/brand/lif-logo.jpg" alt={settings.company_name || 'Long Island Finishing'} />
          <div className="pdaddr2">
            <b>{settings.company_name || 'Long Island Finishing Inc.'}</b>
            {addressLines(settings).map(x => <div key={x}>{x}</div>)}
            {settings.phone && <div>{settings.phone}</div>}
            {settings.email && <div>{settings.email}</div>}
          </div>
        </div>
        <div className="pdtitlebox">
          <div className="pdtitle2">{title}</div>
          {meta.length > 0 && (
            <table className="pdmeta2"><tbody>
              {meta.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
            </tbody></table>
          )}
          {sub}
        </div>
      </div>
      <div className="pdrule" />
    </>
  )
}

function DocFoot({ settings }) {
  return <div className="pdfoot">{[settings.company_name || 'Long Island Finishing Inc.', settings.phone, settings.email].filter(Boolean).join('  ·  ')}</div>
}

/* Part cell: number + rev in bold; finish, material and notes under it */
function PartCell({ p, l, withNotes = true }) {
  const finish = l.finish || p?.finish
  return (
    <td className="pdpart">
      <b>{partNo(p)}</b>
      {finish && <div className="pdspec">{finish}</div>}
      {p?.material && <div className="pdspec">Mat: {p.material}</div>}
      {withNotes && p?.notes && <div className="pdpartnote">{p.notes}</div>}
    </td>
  )
}
const addDaysIso = (d, n) => { const x = d ? parse(d) : new Date(); x.setDate(x.getDate() + n); return iso(x) }

function AddressBox({ label, r }) {
  if (!r) return <div className="pdbox2"><div className="pdlabel2">{label}</div>—</div>
  return (
    <div className="pdbox2">
      <div className="pdlabel2">{label}</div>
      <b>{r.name}</b>
      {r.contact_name && <div>Attn: {r.contact_name}</div>}
      {addressLines(r).map(x => <div key={x}>{x}</div>)}
      {(r.phone || r.email) && <div>{[r.phone, r.email].filter(Boolean).join(' · ')}</div>}
    </div>
  )
}

/* Packing list, certificate, invoice (for the customer) */
function CustomerDoc({ doc, job, jobLines, date, photos }) {
  const { customerById, partById, settings, mainPhotoByPart } = useData()
  const showPics = doc.key === 'packing' && photos
  const cust = customerById[job.customer_id]
  const total = jobLines.reduce((s, l) => s + custAmt(l), 0)
  const pcs = jobLines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
  const terms = Number(cust?.terms_days ?? 30)
  const meta = doc.key === 'invoice'
    ? [['Invoice #', job.invoice_number || job.job_number], ['Date', paperDay(date)], ['Due date', paperDay(addDaysIso(date, terms))], ['Terms', terms ? `Net ${terms}` : 'Due on receipt']]
    : [['Date', paperDay(date)], ['Job #', job.job_number], ['Customer PO', job.customer_po]]
  return (
    <div className="printdoc pd2" data-doc={doc.key}>
      <CompanyHead settings={settings} title={doc.title} meta={meta} />
      <div className="pdtwo2">
        <AddressBox label={doc.to} r={cust} />
        <div className="pdbox2">
          <div className="pdlabel2">Reference</div>
          <div>Customer PO: <b>{job.customer_po || '—'}</b></div>
          {doc.key !== 'invoice' && <div>Our job #: <b>{job.job_number}</b></div>}
          <div>{jobLines.length} {jobLines.length === 1 ? 'line' : 'lines'} · {pcs.toLocaleString()} pcs</div>
        </div>
      </div>

      {doc.key === 'invoice' && (
        <table className="pdtable2">
          <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {jobLines.map(l => {
              const p = partById[l.part_id]
              const lot = l.price_type === 'lot'
              return (
                <tr key={l.id}>
                  <td className="pdpart"><b>{partNo(p)}</b> <span className="pdpcs">{l.quantity?.toLocaleString()} pcs</span>
                    {(l.finish || p?.finish) && <div className="pdspec">{l.finish || p?.finish}</div>}
                  </td>
                  <td className="num">{lot ? 1 : l.quantity?.toLocaleString()}</td>
                  <td className="num">{lot ? money(l.customer_price) : unit(l.customer_price)}</td>
                  <td className="num">{money(custAmt(l))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {doc.key === 'invoice' && (
        <div className="pdtotalrow">
          <div className="pdthanks">Thank you for your business!</div>
          <div className="pdtotalbox"><span>Balance due</span><b>{money(total)}</b></div>
        </div>
      )}

      {doc.key !== 'invoice' && (
        <table className="pdtable2">
          <thead><tr>{showPics && <th style={{ width: 60 }}></th>}<th>Part</th><th className="num">Qty</th></tr></thead>
          <tbody>
            {jobLines.map(l => {
              const p = partById[l.part_id]
              const ph = mainPhotoByPart[l.part_id]
              return (
                <tr key={l.id}>
                  {showPics && <td>{ph && <img className="pdthumb" src={ph.thumb_path || ph.storage_path} alt="" />}</td>}
                  <PartCell p={p} l={l} withNotes={false} />
                  <td className="num">{l.quantity?.toLocaleString()}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr>{showPics && <td />}<td className="num">Total pieces</td><td className="num">{pcs.toLocaleString()}</td></tr></tfoot>
        </table>
      )}

      {doc.key === 'packing' && (
        <div className="pdsignrow">
          <div className="pdsignline"><span /><label>Received by</label></div>
        </div>
      )}

      {doc.key === 'cert' && (
        <div className="pdcert">
          <p className="pdcerttext">{CERT_TEXT}</p>
          <div className="pdcertsign">
            {settings.signature ? <img src={settings.signature} alt="Signature" /> : <div className="pdsigspace" />}
            <div className="pdsigline" />
            <div className="pdsigname">{settings.signer_name || ' '}</div>
            {settings.signer_title && <div className="pdsigtitle">{settings.signer_title}</div>}
            <div className="pdsigtitle">{settings.company_name || 'Long Island Finishing Inc.'}</div>
          </div>
        </div>
      )}
      <DocFoot settings={settings} />
    </div>
  )
}

/* Job sheet: the whole job on one page for the shop, always with pricing */
function JobSheet({ job, jobLines, date }) {
  const { customerById, partById, vendorById, mainPhotoByPart, pos } = useData()
  const cust = customerById[job.customer_id]
  const ct = jobLines.reduce((s, l) => s + custAmt(l), 0)
  const vt = jobLines.reduce((s, l) => s + vendAmt(l), 0)
  const margin = ct - vt
  const d = x => (x ? paperDay(x) : '')
  const priceText = l => (l.price_type === 'lot' ? <>Lot <b className="cc">{money(l.customer_price)}</b></> : <span className="cc">{unit(l.customer_price)}</span>)
  const costText = l => (l.cost_type === 'group' ? 'In lot' : l.cost_type === 'lot' ? <>Lot <span className="vc">{money(l.vendor_price)}</span></> : <span className="vc">{unit(l.vendor_price)}</span>)
  return (
    <div className="printdoc jobsheet2">
      <div className="js-head">
        <div>
          <h2>Job {job.job_number} <span className={'js-pill ' + job.status}>{job.status === 'invoiced' ? 'Invoiced' : 'Open'}</span>{jobLines.some(l => l.hot) && <span className="pdhottag">HOT</span>}{jobLines.some(l => l.issue) && <span className="js-issue">ISSUE</span>}</h2>
          <div className="js-sub">{cust?.name || 'No customer'} · PO {job.customer_po || 'none'} · Created {dateFmt(job.created_at)}</div>
        </div>
        <div className="js-date">Printed {paperDay(date)}</div>
      </div>
      <div className="js-stats">
        <div><span>Cust total</span><b className="cc">{money(ct)}</b></div>
        <div><span>Vendor total</span><b className="vc">{money(vt)}</b></div>
        <div><span>Margin</span><b className="mc">{money(margin)}</b></div>
        <div><span>Margin %</span><b>{ct ? Math.round((margin / ct) * 100) : 0}%</b></div>
      </div>
      <table className="js-table">
        <thead><tr><th>Part #</th><th>Finish</th><th className="num">Qty</th><th className="num">Cust price</th><th className="num">Amount</th><th>Vendor</th><th className="num">Vendor cost</th><th className="num">Vendor amt</th><th className="num">Margin</th></tr></thead>
        <tbody>
          {jobLines.map(l => {
            const p = partById[l.part_id]
            const ph = mainPhotoByPart[l.part_id]
            const po = l.vendor_po_id && pos.find(x => x.id === l.vendor_po_id)
            const grouped = l.cost_type === 'group'
            const cd = d(l.due_date || job.due_date), vd = d(l.vendor_due_date)
            return (
              <tr key={l.id}>
                <td>
                  <div className="js-part">
                    {ph ? <img className="pdthumb" src={ph.thumb_path || ph.storage_path} alt="" /> : <span className="js-nopic" />}
                    <div>
                      <b>{partNo(p) || '(deleted part)'}</b>{l.hot && <span className="pdhottag">HOT</span>}{l.issue && <span className="js-issue">ISSUE</span>}
                      <div className="js-dues">{cd && <span>Cust {cd}</span>}{vd && <span className="v">Vend {vd}</span>}</div>
                      {p?.notes && <div className="pdpartnote">{p.notes}</div>}
                    </div>
                  </div>
                </td>
                <td>{l.finish || p?.finish || '—'}{p?.material && <div className="pdpartnote">Mat: {p.material}</div>}</td>
                <td className="num">{l.quantity?.toLocaleString()}</td>
                <td className="num">{priceText(l)}</td>
                <td className="num cc">{money(custAmt(l))}</td>
                <td>{vendorById[l.vid]?.name || '—'}{po ? <div className="pdpartnote">On PO {po.po_number}</div> : null}</td>
                <td className="num">{costText(l)}</td>
                <td className="num">{grouped ? 'in lot' : <span className="vc">{money(vendAmt(l))}</span>}</td>
                <td className="num mc">{grouped ? 'see lot' : money(custAmt(l) - vendAmt(l))}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot><tr><td colSpan="4" className="num">Totals</td><td className="num cc">{money(ct)}</td><td colSpan="2"></td><td className="num vc">{money(vt)}</td><td className="num mc">{money(margin)}</td></tr></tfoot>
      </table>
      {job.notes && <div className="js-notes"><b>Job notes:</b> {job.notes}</div>}
    </div>
  )
}

export default function PrintPanel({ jobId, sheet, onClose }) {
  const { jobById, lines, reload, customerById } = useData()
  const { toast } = useUI()
  const [pick, setPick] = useState(sheet ? { sheet: true, packing: false, cert: false, invoice: false } : { sheet: false, packing: true, cert: true, invoice: true })
  const job = jobById[jobId]
  const [date, setDate] = useState(job?.paper_date || today())
  const [invNum, setInvNum] = useState(job?.invoice_number || '')
  const [emailing, setEmailing] = useState(false)
  const [sentKey, setSentKey] = useState(0)
  const [dl, setDl] = useState(false)
  const [packPics, setPackPics] = useState(() => { try { return localStorage.getItem('packPics') === '1' } catch { return false } })
  const togglePackPics = v => { setPackPics(v); try { localStorage.setItem('packPics', v ? '1' : '0') } catch { /* private mode */ } }
  if (!job) return null
  const saveInvNum = async () => {
    if ((job.invoice_number || '') === invNum.trim()) return
    try { await api.setInvoiceNumber(job.id, invNum.trim()); await reload() } catch (e) { toast('Could not save the invoice #: ' + e.message, 'error') }
  }
  const jobLines = lines.filter(l => l.job_id === jobId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const chosen = DOCS.filter(d => pick[d.key])
  const any = chosen.length || pick.sheet

  const changeDate = async v => {
    if (!v) return
    setDate(v)
    try { await api.setPaperDate(job.id, v); await reload() } catch (e) { toast('Could not save the date: ' + e.message, 'error') }
  }
  // Printing, downloading or emailing the invoice marks the job as invoiced (Reopen on the job undoes it)
  const markInvoiced = async () => {
    if (job.status !== 'open') return
    try { await api.setJobStatus(job.id, 'invoiced'); await reload(); toast(`Job ${job.job_number} marked as invoiced`) }
    catch (e) { toast('Could not mark invoiced: ' + e.message, 'error') }
  }
  const prep = async () => {
    await saveInvNum()
    if (job.paper_date !== date) { try { await api.setPaperDate(job.id, date) } catch { /* the date still prints */ } }
  }
  const print = async () => {
    await prep()
    if (pick.invoice) await markInvoiced()
    setTimeout(() => window.print(), 50)
  }
  const invNo = job.invoice_number || invNum.trim() || job.job_number
  const custName = (customerById[job.customer_id]?.name || 'customer').replace(/\.+$/, '')
  const docTitle = k => (k === 'invoice' ? `Invoice ${invNo}` : k === 'packing' ? 'Packing List' : 'Certificate')
  const fileName = k => `${k === 'invoice' ? `Invoice ${invNo}` : `${docTitle(k)} ${job.job_number}`} - ${custName}.pdf`.replace(/[\\/:*?"<>|]/g, '')
  const custDocs = sheet ? [] : ['invoice', 'packing', 'cert'].filter(k => pick[k]) // invoice first in emails
  // The job sheet is shop-only: print or download, never email
  const downloadSheet = async () => {
    setDl(true)
    try { await downloadPdf(document.querySelector('.printdoc.jobsheet2'), `Job sheet ${job.job_number} - ${custName}.pdf`.replace(/[\\/:*?"<>|]/g, ''), true) }
    catch (e) { toast('Could not make the PDF: ' + e.message, 'error') }
    setDl(false)
  }
  const download = async () => {
    setDl(true)
    try {
      await prep()
      for (const k of custDocs) await downloadPdf(document.querySelector(`.printdoc[data-doc="${k}"]`), fileName(k))
      if (custDocs.includes('invoice')) await markInvoiced()
    } catch (e) { toast('Could not make the PDF: ' + e.message, 'error') }
    setDl(false)
  }

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap">
        <div className="printtools">
          {sheet ? <>
          <b style={{ marginRight: 8 }}>Job sheet for job {job.job_number}</b>
          <label className="check">Date <input type="date" value={date} onChange={e => changeDate(e.target.value)} /></label>
          <div className="spacer" />
          <span className="muted small">For the shop only. It can’t be emailed from the app.</span>
          <button className="btn primary" onClick={print}><Icon name="print" size={16} /> Print</button>
          <button className="btn secondary" disabled={dl} onClick={downloadSheet}><Icon name="download" size={16} /> {dl ? 'Making PDF…' : 'Download PDF'}</button>
          <button className="btn secondary" onClick={onClose}>Close</button>
          </> : <>
          <b style={{ marginRight: 8 }}>Paperwork for job {job.job_number}</b>
          {DOCS.map(d => (
            <label key={d.key} className="check"><input type="checkbox" checked={pick[d.key]} onChange={e => setPick({ ...pick, [d.key]: e.target.checked })} /> {d.title}</label>
          ))}
          <label className="check">Date on paperwork <input type="date" value={date} onChange={e => changeDate(e.target.value)} /></label>
          {pick.packing && <label className="check"><input type="checkbox" checked={packPics} onChange={e => togglePackPics(e.target.checked)} /> Pictures on packing list</label>}
          {pick.invoice && <label className="check">Invoice # <input className="invnum" value={invNum} placeholder={job.job_number} onChange={e => setInvNum(e.target.value)} onBlur={saveInvNum} /></label>}
          <div className="spacer" />
          {custDocs.length > 0 && <SentStatus docType="invoice" docId={job.id} refresh={sentKey} docs={custDocs} />}
          {pick.invoice && job.status === 'open' && <span className="muted small">Emailing, printing or downloading the invoice marks the job invoiced</span>}
          {custDocs.length > 0 && <button className="btn primary" onClick={async () => { await prep(); setEmailing(true) }}><Icon name="mail" size={16} /> Email to customer</button>}
          <button className={'btn ' + (custDocs.length ? 'secondary' : 'primary')} disabled={!any} onClick={print}><Icon name="print" size={16} /> Print</button>
          {custDocs.length > 0 && <button className="btn secondary" disabled={dl} onClick={download}><Icon name="download" size={16} /> {dl ? 'Making PDF…' : custDocs.length > 1 ? `Download ${custDocs.length} PDFs` : 'Download PDF'}</button>}
          <button className="btn secondary" onClick={onClose}>Close</button>
          </>}
        </div>
        {emailing && !sheet && (
          <EmailWindow docType="invoice" docId={job.id} docLabel={`Job ${job.job_number}${job.customer_po ? ` · your PO ${job.customer_po}` : ''}`}
            attachments={custDocs.map(k => ({ doc: k, title: docTitle(k), filename: fileName(k), getNode: () => document.querySelector(`.printdoc[data-doc="${k}"]`) }))}
            summary={`${jobLines.length} line${jobLines.length === 1 ? '' : 's'} · ${money(jobLines.reduce((t, l) => t + custAmt(l), 0))}`}
            company={customerById[job.customer_id]} vars={{ INVOICE: job.invoice_number || invNum || job.job_number, CUSTPO: job.customer_po || '' }}
            onSent={docs => { setSentKey(k => k + 1); if (docs.includes('invoice')) markInvoiced() }} onClose={() => { setEmailing(false); setSentKey(k => k + 1) }} />
        )}
        {sheet && <JobSheet job={job} jobLines={jobLines} date={date} />}
        {!sheet && chosen.map(d => <CustomerDoc key={d.key} doc={d} job={job} jobLines={jobLines} date={date} photos={packPics} />)}
      </div>
    </div>
  )
}

/* The printed vendor PO. Never shows our job #, the customer's name or the customer's PO. */
function PoDoc({ poNum, vendor, rows, lot, total, settings, partById, status, date }) {
  return (
    <div className="printdoc pd2" data-doc="po">
      <CompanyHead settings={settings} title="Purchase Order" meta={[['PO #', <b key="p">{poNum || 'assigned when created'}{status === 'void' ? ' (VOID)' : ''}</b>], ['PO date', paperDay(date)]]} />
      <div className="pdtwo2">
        <AddressBox label="Vendor" r={vendor} />
        <div className="pdbox2"><div className="pdlabel2">Ship to / return to</div><b>{settings.company_name || 'Long Island Finishing Inc.'}</b>{addressLines(settings).map(x => <div key={x}>{x}</div>)}{settings.phone && <div>{settings.phone}</div>}</div>
      </div>
      <table className="pdtable2 potable">
        <thead><tr><th>Part / finish</th><th className="num">Qty</th><th>Due</th><th className="num">Rate</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {rows.map(l => {
            const p = partById[l.part_id]
            const inLot = lot && (l.vendor_lot_id === lot.id || l.inLot)
            return (
              <tr key={l.id}>
                <PartCell p={p} l={l} />
                <td className="num">{l.quantity?.toLocaleString()}</td>
                <td>{l.vendor_due_date ? paperDay(l.vendor_due_date) : ''}</td>
                <td className="num">{inLot ? 'In lot' : l.cost_type === 'lot' ? `Lot (${l.quantity?.toLocaleString()} pcs)` : unit(l.vendor_price)}</td>
                <td className="num">{inLot ? '' : money(vendAmt(l))}</td>
              </tr>
            )
          })}
          {lot && (
            <tr className="pdlotrow">
              <td colSpan="4">Lot charge for the parts marked “In lot”{lot.note ? ` (${lot.note})` : ''}</td>
              <td className="num">{money(lot.amount)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="pdtotalrow"><div /><div className="pdtotalbox"><span>PO total</span><b>{money(total)}</b></div></div>
      <DocFoot settings={settings} />
    </div>
  )
}

/*
  Vendor PO screen.
  Without poId: build a new PO from any open lines going to this vendor (across jobs and customers), with an optional lot charge.
  With poId: view, print, edit the lot charge, or void an existing PO.
*/
export function VendorPoPanel({ jobId, vendorId, poId, onClose }) {
  const [emailing, setEmailing] = useState(false)
  const [sentKey, setSentKey] = useState(0)
  const [dl, setDl] = useState(false)
  const [justMade, setJustMade] = useState(false)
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
            {po.status !== 'void' && <SentStatus docType="po" docId={po.id} refresh={sentKey} />}
            <div className="spacer" />
            {lot && po.status !== 'void' && !editLot && <button className="btn secondary" onClick={() => setEditLot({ amount: lot.amount, note: lot.note || '' })}>Edit lot charge</button>}
            {po.status !== 'void' && <button className="btn secondary" onClick={voidIt}>Void PO</button>}
            {po.status !== 'void' && <button className="btn primary" onClick={() => setEmailing(true)}><Icon name="mail" size={16} /> Email PO</button>}
            <button className={'btn ' + (po.status === 'void' ? 'primary' : 'secondary')} onClick={() => window.print()}><Icon name="print" size={16} /> Print</button>
            <button className="btn secondary" disabled={dl} onClick={async () => {
              setDl(true)
              try { await downloadPdf(document.querySelector('.printdoc[data-doc="po"]'), `PO ${po.po_number} - ${(vendorById[po.vendor_id]?.name || 'vendor').replace(/\.+$/, '')}.pdf`.replace(/[\\/:*?"<>|]/g, '')) }
              catch (e) { toast('Could not make the PDF: ' + e.message, 'error') }
              setDl(false)
            }}><Icon name="download" size={16} /> {dl ? 'Making PDF…' : 'Download PDF'}</button>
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
          {justMade && po.status !== 'void' && <div className="madenote">✓ PO {po.po_number} is saved. Email it, print it, or download it. You can also close this and come back to it later from the vendor’s POs tab.</div>}
          {lot && <LotShares rows={rows} lot={lot} jobById={jobById} />}
          <PoDoc date={poDateOf(po)} poNum={po.po_number} status={po.status} vendor={vendorById[po.vendor_id]} rows={rows} lot={lot} total={total} settings={settings} partById={partById} mainPhotoByPart={mainPhotoByPart} jobById={jobById} />
          {emailing && (
            <EmailWindow docType="po" docId={po.id} docLabel={`PO ${po.po_number}`}
              attachments={[{ doc: 'po', title: `PO ${po.po_number}`, filename: `PO ${po.po_number} - ${(settings.company_name || 'Long Island Finishing').replace(/[^\w .-]/g, '')}.pdf`, getNode: () => document.querySelector('.printdoc[data-doc="po"]') }]}
              summary={`${rows.length} part${rows.length === 1 ? '' : 's'} · ${money(total)}`}
              company={vendorById[po.vendor_id]} vars={{ PO: po.po_number }}
              getNode={() => document.querySelector('.printdoc[data-doc="po"]')}
              onSent={() => setSentKey(k => k + 1)} onClose={() => { setEmailing(false); setSentKey(k => k + 1) }} />
          )}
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
      const snapshot = chosen.map(l => ({ job: jobById[l.job_id]?.job_number, part: partNo(partById[l.part_id]), qty: l.quantity, finish: l.finish || partById[l.part_id]?.finish, cost_type: lot ? 'group' : l.cost_type, vendor_price: l.vendor_price, hot: l.hot }))
      const po = await api.createPo({ vendorId: vid, lineIds: chosen.map(l => l.id), lot: lot ? { amount: lot.amount, note: lotNote } : null, total, snapshot, poDate: newPoDate })
      await reload()
      toast(`PO ${po.po_number} created`)
      setJustMade(true)
      setViewId(po.id)
    } catch (e) { toast('Could not create PO: ' + e.message, 'error') }
    setBusy(false)
  }

  return (
    <div className="overlay printoverlay" style={{ zIndex: 60 }}>
      <div className="printwrap wide">
        <div className="printtools">
          <b>New vendor PO</b>
          <select value={vid} onChange={e => { setVid(e.target.value); setPicked([]) }}>
            <VendorOptions vendors={vendors} />
          </select>
          <label className="check">PO date <input type="date" value={newPoDate} onChange={e => e.target.value && setNewPoDate(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={withInvoiced} onChange={e => setWithInvoiced(e.target.checked)} /> Include invoiced jobs</label>
          <div className="spacer" />
          <button className="btn primary" disabled={!chosen.length || busy || (lotOn && lotAmt === '')} onClick={create}><Icon name="file" size={16} /> {busy ? 'Creating…' : `Create PO (${chosen.length})`}</button>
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
                        <b>{partNo(p)}</b> {l.hot && <HotTag />} <span className="muted">· {l.quantity?.toLocaleString()} pcs · {l.finish || p?.finish || 'no finish'}</span>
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
