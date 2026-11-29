import { useState } from 'react'
import { api, useData } from '../lib/data'
import { money, nextJobNumber, num } from '../lib/format'
import { Drawer, Field, FinishInput, Icon, PriceInput, Thumb, useUI } from './ui'
import { finishesFrom } from '../lib/history'
import { custAmt, vendAmt } from '../lib/calc'
import LineEditor, { blankLine, toRow } from './LineEditor'

/* New job (with its parts) or edit an existing job's details */
export function JobForm({ id, presetCustomer, level, onClose }) {
  const { jobs, jobById, customers, reload } = useData()
  const { toast, openPanel, showJob } = useUI()
  const job = id ? jobById[id] : null
  const [f, setF] = useState({
    job_number: job?.job_number ?? nextJobNumber(jobs),
    customer_id: job?.customer_id ?? presetCustomer ?? '',
    customer_po: job?.customer_po ?? '',
    notes: job?.notes ?? '',
  })
  const [lines, setLines] = useState([blankLine()])
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const dupe = jobs.some(j => j.id !== id && j.job_number === f.job_number.trim())
  const valid = f.job_number.trim() && !dupe

  const save = async () => {
    if (!valid) return
    setSaving(true)
    try {
      const saved = await api.saveJob(id, { ...f, customer_id: f.customer_id || null })
      if (!id) await api.addLines(saved.id, lines.filter(l => l.part_id).map(toRow))
      await reload()
      toast(`Job ${saved.job_number} saved`)
      onClose()
      if (!id) showJob(saved.id)
    } catch (e) {
      toast('Could not save job: ' + e.message, 'error')
      setSaving(false)
    }
  }

  return (
    <Drawer level={level} wide={!id} title={id ? `Edit job ${job?.job_number}` : 'New job'} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={!valid || saving} onClick={save}>{saving ? 'Saving…' : 'Save job'}</button>
      </>}>
      <div className="formgrid three">
        <Field label="Job number" required hint={dupe ? 'That job number is already used.' : null}>
          <input value={f.job_number} onChange={set('job_number')} autoFocus={!id} />
        </Field>
        <Field label="Customer">
          <div className="withbtn">
            <select value={f.customer_id} onChange={set('customer_id')}>
              <option value="">Choose a customer</option>
              {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn secondary small" onClick={() => openPanel({ type: 'customer-form', onSaved: c => setF(x => ({ ...x, customer_id: c.id })) })}>New</button>
          </div>
        </Field>
        <Field label="Customer PO"><input value={f.customer_po} onChange={set('customer_po')} placeholder="e.g. PO-88420" /></Field>
        <Field label="Job notes" full><textarea value={f.notes} onChange={set('notes')} placeholder="Due date, pickup, anything about this job…" style={{ height: 64 }} /></Field>
      </div>
      {!id && (
        <>
          <h4 className="sectionhead">Parts on this job</h4>
          <LineEditor lines={lines} setLines={setLines} customerId={f.customer_id} />
        </>
      )}
    </Drawer>
  )
}

/* Add parts to an existing job */
export function AddLinesPanel({ jobId, level, onClose }) {
  const { jobById, reload } = useData()
  const { toast } = useUI()
  const job = jobById[jobId]
  const [lines, setLines] = useState([blankLine()])
  const [saving, setSaving] = useState(false)
  const ready = lines.some(l => l.part_id)

  const save = async () => {
    setSaving(true)
    try {
      await api.addLines(jobId, lines.filter(l => l.part_id).map(toRow))
      await reload()
      toast('Parts added')
      onClose()
    } catch (e) {
      toast('Could not add parts: ' + e.message, 'error')
      setSaving(false)
    }
  }

  return (
    <Drawer level={level} wide title={`Add parts to job ${job?.job_number}`} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={!ready || saving} onClick={save}>{saving ? 'Saving…' : 'Add to job'}</button>
      </>}>
      <LineEditor lines={lines} setLines={setLines} customerId={job?.customer_id} />
    </Drawer>
  )
}

/* Vendor lot: one vendor charge covering several lines of a job. The customer still sees separate charges. */
export function VendorLotPanel({ jobId, lotId, level, onClose }) {
  const { jobById, lotById, lines, vendors, vendorById, partById, mainPhotoByPart, reload } = useData()
  const { toast } = useUI()
  const job = jobById[jobId]
  const lot = lotId ? lotById[lotId] : null
  const jobLines = lines.filter(l => l.job_id === jobId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const prevIds = jobLines.filter(l => lotId && l.vendor_lot_id === lotId).map(l => l.id)
  const firstVendor = lot?.vendor_id || jobLines.find(l => l.vid)?.vid || ''
  const [vendorId, setVendorId] = useState(firstVendor)
  const [amount, setAmount] = useState(lot?.amount ?? '')
  const [note, setNote] = useState(lot?.note ?? '')
  const [picked, setPicked] = useState(lotId ? prevIds : jobLines.filter(l => l.vid === firstVendor && l.cost_type !== 'group').map(l => l.id))
  const [saving, setSaving] = useState(false)
  const valid = vendorId && picked.length > 0 && amount !== ''

  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const save = async () => {
    setSaving(true)
    try {
      await api.saveLot(lotId, { job_id: jobId, vendor_id: vendorId, amount: num(amount), note }, picked, prevIds)
      await reload()
      toast('Vendor lot saved, totals updated')
      onClose()
    } catch (e) { toast('Could not save vendor lot: ' + e.message, 'error'); setSaving(false) }
  }
  const remove = async () => {
    if (!confirm('Remove this vendor lot? Its parts go back to their own vendor cost each.')) return
    try { await api.deleteLot(lot, prevIds); await reload(); toast('Vendor lot removed'); onClose() }
    catch (e) { toast('Could not remove vendor lot: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} title={lot ? 'Edit vendor lot' : 'New vendor lot'} subtitle={`Job ${job?.job_number} · one vendor charge for several parts`} onClose={onClose}
      footer={<>
        {lot ? <button className="btn secondary" onClick={remove}>Remove lot</button> : <button className="btn secondary" onClick={onClose}>Cancel</button>}
        <div className="spacer" />
        <button className="btn primary" disabled={!valid || saving} onClick={save}>{saving ? 'Saving…' : 'Save vendor lot'}</button>
      </>}>
      <div className="formgrid">
        <Field label="Vendor" required>
          <select value={vendorId} onChange={e => setVendorId(e.target.value)}>
            <option value="">Choose a vendor</option>
            {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
        <Field label="Lot charge (total)" required><input type="number" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></Field>
        <Field label="Note (prints on the vendor PO)" full><input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Minimum lot charge" /></Field>
      </div>
      <h4 className="sectionhead">Parts in this lot</h4>
      <div className="picklist">
        {jobLines.map(l => {
          const inOther = l.cost_type === 'group' && l.vendor_lot_id && l.vendor_lot_id !== lotId
          return (
            <label key={l.id} className={'pickrow' + (picked.includes(l.id) ? ' on' : '') + (inOther ? ' disabled' : '')}>
              <input type="checkbox" disabled={inOther} checked={picked.includes(l.id)} onChange={() => toggle(l.id)} />
              <Thumb photo={mainPhotoByPart[l.part_id]} size={32} />
              <div style={{ flex: 1 }}>
                <b>{partById[l.part_id]?.part_number}</b> <span className="muted">· {l.quantity?.toLocaleString()} pcs · {l.finish || partById[l.part_id]?.finish || 'no finish'}</span>
                <div className="muted small">{inOther ? 'Already in another vendor lot' : `Now: ${vendorById[l.vid]?.name || 'no vendor'}, ${l.cost_type === 'lot' ? 'lot ' + money(l.vendor_price) : money(l.vendor_price) + ' each'}`}</div>
              </div>
            </label>
          )
        })}
      </div>
      <p className="muted small">Checked parts move to this vendor and are covered by the lot charge. The vendor PO lists them with one lot charge line.</p>
    </Drawer>
  )
}

/* Edit one part line on a job. Changes here only affect this job, never the part's own prices. */
export function EditLinePanel({ lineId, level, onClose }) {
  const data = useData()
  const { lines, partById, jobById, vendors, lotById, lots, mainPhotoByPart, reload } = data
  const { toast } = useUI()
  const l = lines.find(x => x.id === lineId)
  const [f, setF] = useState(l ? { ...l, customer_price: l.customer_price ?? '', vendor_price: l.vendor_price ?? '', vendor_id: l.vid || '', finish: l.finish || '' } : null)
  const [saving, setSaving] = useState(false)
  if (!l || !f) return null
  const p = partById[l.part_id]
  const job = jobById[l.job_id]
  const set = k => v => setF(x => ({ ...x, [k]: v?.target ? v.target.value : v }))
  const grouped = f.cost_type === 'group'
  const lotLetter = grouped ? String.fromCharCode(65 + lots.filter(x => x.job_id === l.job_id).findIndex(x => x.id === l.vendor_lot_id)) : ''
  const preview = { ...f, quantity: parseInt(f.quantity) || 0 }

  const save = async () => {
    setSaving(true)
    try {
      await api.updateLine(l.id, {
        quantity: Math.max(1, parseInt(f.quantity) || 1),
        customer_price: num(f.customer_price),
        vendor_price: num(f.vendor_price),
        vendor_id: f.vendor_id || null,
        finish: (f.finish || '').trim() || null,
        hot: !!f.hot,
        price_type: f.price_type,
        cost_type: f.cost_type,
      })
      await reload()
      toast('Line saved, totals updated')
      onClose()
    } catch (e) { toast('Could not save line: ' + e.message, 'error'); setSaving(false) }
  }

  return (
    <Drawer level={level} onClose={onClose}
      title={<span className="titlethumb"><Thumb photo={mainPhotoByPart[l.part_id]} size={40} /> {p?.part_number} on job {job?.job_number}</span>}
      subtitle="Changes here only affect this job, not the part or its price history."
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save line'}</button>
      </>}>
      <div className="formgrid">
        <Field label="Qty (pieces)"><input type="number" min="1" inputMode="numeric" value={f.quantity} onChange={set('quantity')} autoFocus /></Field>
        <Field label="Rush"><label className={'hotcheck' + (f.hot ? ' on' : '')}><input type="checkbox" checked={!!f.hot} onChange={e => set('hot')(e.target.checked)} /> <Icon name="flame" size={14} /> HOT</label></Field>
        <Field label="Finish" full><FinishInput value={f.finish} options={finishesFrom(data)} onChange={set('finish')} /></Field>
        <Field label="Customer price" full hint={f.price_type === 'lot' ? `Lot total for ${preview.quantity.toLocaleString()} pcs` : null}>
          <PriceInput type={f.price_type} onType={set('price_type')} value={f.customer_price} onValue={set('customer_price')} />
        </Field>
        <Field label="Vendor" hint={grouped ? 'Set by the vendor lot' : null}>
          <select value={f.vendor_id} disabled={grouped} onChange={set('vendor_id')}><option value="">None</option>{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </Field>
        <Field label="Vendor cost" hint={grouped ? `Covered by vendor lot ${lotLetter} (${money(lotById[l.vendor_lot_id]?.amount)}). Edit or remove the lot on the job.` : null}>
          <PriceInput type={f.cost_type} onType={set('cost_type')} value={f.vendor_price} onValue={set('vendor_price')} groupLabel={grouped ? `In vendor lot ${lotLetter}` : null} />
        </Field>
      </div>
      <div className="linepreview">
        <span>Customer <b>{money(custAmt(preview))}</b></span>
        {!grouped && <span>Vendor <b>{money(vendAmt(preview))}</b></span>}
        {!grouped && <span>Margin <b>{money(custAmt(preview) - vendAmt(preview))}</b></span>}
      </div>
    </Drawer>
  )
}
