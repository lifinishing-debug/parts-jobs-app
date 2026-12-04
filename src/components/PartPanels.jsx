import { partNo } from '../lib/partno'
import { useState } from 'react'
import { api, useData } from '../lib/data'
import { partHistory, partStats, finishesFrom } from '../lib/history'
import { custAmt } from '../lib/calc'
import { dateFmt, money, money0, pct, unit } from '../lib/format'
import { Drawer, Empty, Field, FinishInput, HotTag, Icon, Pill, Stat, Thumb, useUI } from './ui'
import Photos from './Photos'

const priceCell = l => (l.price_type === 'lot' ? <>Lot <span className="cc">{money(l.customer_price)}</span></> : <span className="cc">{unit(l.customer_price)}</span>)
const costCell = l =>
  l.cost_type === 'group' ? <>Lot share <span className="vc">{money(l.share)}</span></> : l.cost_type === 'lot' ? <>Lot <span className="vc">{money(l.vendor_price)}</span></> : <span className="vc">{unit(l.vendor_price)}</span>
const has = v => v !== null && v !== undefined && v !== ''

/* Everything about one part: its prices, notes and photos, and full job history (past and current) */
export function PartPanel({ id, level, onClose }) {
  const data = useData()
  const { partById, customerById, vendorById, photos, mainPhotoByPart, reload } = data
  const { openPanel, showJob, toast } = useUI()
  const [editNotes, setEditNotes] = useState(null)
  const part = partById[id]
  if (!part) return <Drawer level={level} title="Part not found" onClose={onClose}><Empty>This part was deleted.</Empty></Drawer>

  const hist = partHistory(id, data)
  const s = partStats(hist)
  const cust = customerById[part.customer_id]
  const vend = vendorById[part.usual_partner_id]
  const m = has(part.customer_price) && has(part.vendor_price) ? part.customer_price - part.vendor_price : null

  const remove = async () => {
    if (hist.length) { toast('This part is on jobs, so it can’t be deleted. Remove it from those jobs first.', 'error'); return }
    if (!confirm(`Delete part ${partNo(part)}? Its photos are deleted too.`)) return
    try { await api.deletePart(id, photos.filter(p => p.part_id === id)); await reload(); toast('Part deleted'); onClose() }
    catch (e) { toast('Could not delete part: ' + e.message, 'error') }
  }
  const saveNotes = async () => {
    try { await api.savePart(id, { notes: editNotes }); await reload(); setEditNotes(null); toast('Notes saved') }
    catch (e) { toast('Could not save notes: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} wide onClose={onClose}
      title={<span className="titlethumb"><Thumb photo={mainPhotoByPart[id]} size={44} /> Part {partNo(part)}</span>}
      subtitle={<>{cust ? <a className="link" onClick={() => openPanel({ type: 'customer', id: cust.id })}>{cust.name}</a> : 'No customer'} · {part.finish || 'No finish set'}{part.material ? ` · Mat: ${part.material}` : ''} · Main vendor: {vend ? <a className="link" onClick={() => openPanel({ type: 'vendor', id: vend.id })}>{vend.name}</a> : 'none'}</>}
      footer={<>
        <button className="btn secondary" onClick={remove}><Icon name="trash" size={16} /> Delete</button>
        <div className="spacer" />
        <button className="btn secondary" onClick={() => openPanel({ type: 'part-form', id })}><Icon name="edit" size={16} /> Edit part</button>
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form', presetCustomer: part.customer_id })}>New job</button>
      </>}>
      <div className="stats four flush">
        <Stat k="Cust Price" color="var(--cust)" v={has(part.customer_price) ? unit(part.customer_price) : '—'} s={s.price ? `Range ${unit(s.price.low)} – ${unit(s.price.high)}` : 'Not run yet'} />
        <Stat k="Vendor Cost" color="var(--vend)" v={has(part.vendor_price) ? unit(part.vendor_price) : '—'} s={s.cost1 ? `Range ${unit(s.cost1.low)} – ${unit(s.cost1.high)}` : ''} />
        <Stat k="Margin each" v={m != null ? unit(m) : '—'} color="var(--marg)" s={m != null ? pct(m, part.customer_price) + '%' : ''} />
        <Stat k="Times run" v={s.jobs} s={`${s.qty.toLocaleString()} pcs total${s.openQty ? `, ${s.openQty.toLocaleString()} open now` : ''}`} />
      </div>

      <div className="notesbox">
        <div className="nbhead">
          <h4>Notes & photos</h4>
          {editNotes === null && <button className="btn ghost" onClick={() => setEditNotes(part.notes || '')}><Icon name="edit" size={16} /> Edit notes</button>}
        </div>
        {editNotes === null
          ? <div className="note">{part.notes || <span className="muted">No notes yet. Add masking, racking or packing instructions.</span>}</div>
          : (
            <div>
              <textarea className="notesedit" value={editNotes} onChange={e => setEditNotes(e.target.value)} autoFocus placeholder="Masking, racking, packing…" />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn primary small" onClick={saveNotes}>Save notes</button>
                <button className="btn secondary small" onClick={() => setEditNotes(null)}>Cancel</button>
              </div>
            </div>
          )}
        <div style={{ marginTop: 14 }}><Photos partId={id} /></div>
      </div>

      <h4 className="sectionhead">History ({hist.length}) <span className="muted small" style={{ fontWeight: 400 }}>· Cust Total {money0(s.rev)}, Vendor Total {money0(s.cost)}</span></h4>
      <div className="tablewrap">
        <table className="grid">
          <thead><tr><th>Date</th><th>Job</th><th>Status</th><th>Customer / PO</th><th className="num">Qty</th><th>Finish</th><th className="num">Cust Price</th><th>Vendor</th><th className="num">Vendor Cost</th><th className="num">Line total</th></tr></thead>
          <tbody>
            {hist.map(l => (
              <tr key={l.id} className="click" onClick={() => showJob(l.job_id)}>
                <td>{dateFmt(l.job.created_at)}</td>
                <td className="link">{l.job.job_number} {l.hot && <HotTag />}</td>
                <td><Pill status={l.job.status} /></td>
                <td>{customerById[l.job.customer_id]?.name || '—'}<div className="muted small">PO {l.job.customer_po || 'none'}</div></td>
                <td className="num">{l.quantity?.toLocaleString()}</td>
                <td>{l.finish || part.finish || '—'}</td>
                <td className="num">{priceCell(l)}</td>
                <td>{vendorById[l.vid]?.name || '—'}</td>
                <td className="num">{costCell(l)}</td>
                <td className="num cc">{money(custAmt(l))}</td>
              </tr>
            ))}
            {!hist.length && <tr><td colSpan="10"><Empty>This part hasn’t been on any jobs yet.</Empty></td></tr>}
          </tbody>
        </table>
      </div>
    </Drawer>
  )
}

/* New or edit part */
export function PartForm({ id, customerId, level, onClose, onSaved }) {
  const data = useData()
  const { partById, parts, customers, vendors, reload } = data
  const { toast, openPanel } = useUI()
  const p = id ? partById[id] : null
  const [f, setF] = useState({
    part_number: p?.part_number ?? '',
    rev: p?.rev ?? '',
    material: p?.material ?? '',
    customer_id: p?.customer_id ?? customerId ?? '',
    finish: p?.finish ?? '',
    usual_partner_id: p?.usual_partner_id ?? '',
    customer_price: p?.customer_price ?? '',
    vendor_price: p?.vendor_price ?? '',
    notes: p?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const dupe = parts.some(x => x.id !== id && x.part_number.trim().toLowerCase() === f.part_number.trim().toLowerCase() && (x.customer_id || '') === (f.customer_id || ''))
  const valid = f.part_number.trim() && !dupe
  const n = v => (v === '' || v === null ? null : Number(v))

  const save = async () => {
    setSaving(true)
    try {
      const saved = await api.savePart(id, {
        ...f,
        part_number: f.part_number.trim(),
        rev: f.rev.trim() || null,
        material: f.material.trim() || null,
        customer_id: f.customer_id || null,
        usual_partner_id: f.usual_partner_id || null,
        customer_price: n(f.customer_price),
        vendor_price: n(f.vendor_price),
      })
      await reload()
      toast(`Part ${partNo(saved)} saved`)
      onClose()
      if (onSaved) onSaved(saved)
      else if (!id) openPanel({ type: 'part', id: saved.id })
    } catch (e) {
      toast('Could not save part: ' + e.message, 'error')
      setSaving(false)
    }
  }

  return (
    <Drawer level={level} title={id ? `Edit part ${partNo(p)}` : 'New part'} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={!valid || saving} onClick={save}>{saving ? 'Saving…' : 'Save part'}</button>
      </>}>
      <div className="formgrid">
        <div className="pnrev">
          <Field label="Part number" required hint={dupe ? 'This customer already has a part with that number.' : null}><input value={f.part_number} onChange={set('part_number')} autoFocus /></Field>
          <Field label="Rev"><input value={f.rev} onChange={set('rev')} placeholder="e.g. A" /></Field>
        </div>
        <Field label="Customer" hint={!f.customer_id ? 'No customer picked. Pick one so this part shows under that customer.' : null}>
          <select value={f.customer_id} onChange={set('customer_id')}>
            <option value="">No specific customer</option>
            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Finish spec"><FinishInput value={f.finish} options={finishesFrom(data)} onChange={v => setF({ ...f, finish: v })} /></Field>
        <Field label="Material" hint="Optional. Prints under the finish on vendor POs. Manage the list in Settings."><FinishInput value={f.material} options={data.materials.map(m => m.name)} onChange={v => setF({ ...f, material: v })} placeholder="Choose or type a material" onAdd={n => api.addMaterial(n)} listName="materials" /></Field>
        <Field label="Main vendor">
          <select value={f.usual_partner_id} onChange={set('usual_partner_id')}>
            <option value="">None</option>
            {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
        <Field label="Cust Price each" hint="Starting price on new jobs."><input type="number" step="0.001" inputMode="decimal" value={f.customer_price} onChange={set('customer_price')} placeholder="0.00" /></Field>
        <Field label="Vendor Cost each" hint="Starting vendor cost on new jobs and POs."><input type="number" step="0.001" inputMode="decimal" value={f.vendor_price} onChange={set('vendor_price')} placeholder="0.00" /></Field>
        <Field label="Notes" full hint="Shown on the part and printed on vendor POs."><textarea value={f.notes} onChange={set('notes')} placeholder="Masking, racking, packing…" /></Field>
      </div>
      {id
        ? <p className="muted small">Changing prices here only affects new jobs. Past jobs keep the prices they were billed at.</p>
        : <p className="muted small">You can add photos after saving the part.</p>}
    </Drawer>
  )
}
