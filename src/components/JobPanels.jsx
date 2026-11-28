import { useState } from 'react'
import { api, useData } from '../lib/data'
import { nextJobNumber } from '../lib/format'
import { Drawer, Field, useUI } from './ui'
import LineEditor, { blankLine, toRow } from './LineEditor'

/* New job (with its parts) or edit an existing job's details */
export function JobForm({ id, presetCustomer, level, onClose }) {
  const data = useData()
  const { jobs, jobById, customers, vendors, reload } = data
  const { toast, openPanel, showJob } = useUI()
  const job = id ? jobById[id] : null
  const [f, setF] = useState({
    job_number: job?.job_number ?? nextJobNumber(jobs),
    customer_id: job?.customer_id ?? presetCustomer ?? '',
    customer_po: job?.customer_po ?? '',
    partner_id: job?.partner_id ?? '',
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
      const saved = await api.saveJob(id, { ...f, customer_id: f.customer_id || null, partner_id: f.partner_id || null })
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
      <div className="formgrid">
        <Field label="Job number" required hint={dupe ? 'That job number is already used.' : null}>
          <input value={f.job_number} onChange={set('job_number')} autoFocus={!id} />
        </Field>
        <Field label="Customer PO"><input value={f.customer_po} onChange={set('customer_po')} placeholder="e.g. PO-88420" /></Field>
        <Field label="Customer">
          <div className="withbtn">
            <select value={f.customer_id} onChange={set('customer_id')}>
              <option value="">Choose a customer</option>
              {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn secondary small" onClick={() => openPanel({ type: 'customer-form', onSaved: c => setF(x => ({ ...x, customer_id: c.id })) })}>New</button>
          </div>
        </Field>
        <Field label="Main partner" hint="Used as the partner on new part lines. Each line can have its own.">
          <div className="withbtn">
            <select value={f.partner_id} onChange={set('partner_id')}>
              <option value="">None</option>
              {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <button className="btn secondary small" onClick={() => openPanel({ type: 'vendor-form', onSaved: v => setF(x => ({ ...x, partner_id: v.id })) })}>New</button>
          </div>
        </Field>
        <Field label="Notes" full><textarea value={f.notes} onChange={set('notes')} placeholder="Masking, racking, due date, pickup…" /></Field>
      </div>
      {!id && (
        <>
          <h4 className="sectionhead">Parts on this job</h4>
          <LineEditor lines={lines} setLines={setLines} customerId={f.customer_id} partnerId={f.partner_id} />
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
      <LineEditor lines={lines} setLines={setLines} customerId={job?.customer_id} partnerId={job?.partner_id} />
    </Drawer>
  )
}
