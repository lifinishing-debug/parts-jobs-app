import { useState } from 'react'
import { api, useData } from '../lib/data'
import { partHistory, partStats, finishesFrom } from '../lib/history'
import { dateFmt, money, money0, pct, unit } from '../lib/format'
import { Drawer, Empty, Field, Icon, Pill, Stat, useUI } from './ui'
import Photos from './Photos'

/* Everything about one part: pricing basics, full job history (past and current), photos */
export function PartPanel({ id, level, onClose }) {
  const data = useData()
  const { partById, customerById, vendorById, reload } = data
  const { openPanel, showJob, toast } = useUI()
  const [tab, setTab] = useState('history')
  const [photoCount, setPhotoCount] = useState(null)
  const part = partById[id]
  if (!part) return <Drawer level={level} title="Part not found" onClose={onClose}><Empty>This part was deleted.</Empty></Drawer>

  const hist = partHistory(id, data)
  const s = partStats(hist)
  const last = hist[0]
  const lastPrice = last?.customer_price ?? part.last_price
  const lastCost = last?.vendor_price
  const unitMargin = (lastPrice || 0) - (lastCost || 0)
  const cust = customerById[part.customer_id]
  const usual = vendorById[part.usual_partner_id]

  const remove = async () => {
    if (hist.length) { toast('This part is on jobs, so it can’t be deleted. Remove it from those jobs first.', 'error'); return }
    if (!confirm(`Delete part ${part.part_number}? Its photos are deleted too.`)) return
    try { await api.deletePart(id); await reload(); toast('Part deleted'); onClose() }
    catch (e) { toast('Could not delete part: ' + e.message, 'error') }
  }

  return (
    <Drawer level={level} wide onClose={onClose}
      title={<>Part {part.part_number}</>}
      subtitle={<>{cust ? <a className="link" onClick={() => openPanel({ type: 'customer', id: cust.id })}>{cust.name}</a> : 'No customer'}{part.description ? ' · ' + part.description : ''}</>}
      footer={<>
        <button className="btn secondary" onClick={remove}><Icon name="trash" size={16} /> Delete</button>
        <div className="spacer" />
        <button className="btn secondary" onClick={() => openPanel({ type: 'part-form', id })}><Icon name="edit" size={16} /> Edit part</button>
        <button className="btn primary" onClick={() => openPanel({ type: 'job-form', presetCustomer: part.customer_id })}>New job</button>
      </>}>
      <div className="stats four flush">
        <Stat k="Last price" v={lastPrice != null ? unit(lastPrice) : '—'} s={last ? `Job ${last.job.job_number}, ${dateFmt(last.job.created_at)}` : 'Not run yet'} />
        <Stat k="Last partner cost" v={lastCost != null ? unit(lastCost) : '—'} s={last?.vid ? vendorById[last.vid]?.name : ''} />
        <Stat k="Margin each" v={last ? unit(unitMargin) : '—'} color={unitMargin >= 0 ? 'var(--green-d)' : 'var(--red)'} s={last ? pct(unitMargin, lastPrice) + '%' : ''} />
        <Stat k="Times run" v={s.jobs} s={`${s.qty.toLocaleString()} pcs total${s.openQty ? `, ${s.openQty.toLocaleString()} open now` : ''}`} />
      </div>
      <div className="info flush">
        <div><div className="k">Finish spec</div><div className="v">{part.finish || '—'}</div></div>
        <div><div className="k">Usual partner</div><div className="v">{usual?.name || '—'}</div></div>
        <div><div className="k">Average price / cost</div><div className="v">{s.qty ? `${unit(s.avgPrice)} / ${unit(s.avgCost)}` : '—'}</div></div>
        <div><div className="k">Total billed</div><div className="v">{money0(s.rev)}</div></div>
        <div><div className="k">Total partner cost</div><div className="v">{money0(s.cost)}</div></div>
        <div><div className="k">Total margin</div><div className="v">{money0(s.rev - s.cost)} ({pct(s.rev - s.cost, s.rev)}%)</div></div>
        {part.notes && <div className="full"><div className="k">Notes</div><div className="v note">{part.notes}</div></div>}
      </div>
      <div className="tabs flush">
        <div className={'tab' + (tab === 'history' ? ' active' : '')} onClick={() => setTab('history')}>History ({hist.length})</div>
        <div className={'tab' + (tab === 'photos' ? ' active' : '')} onClick={() => setTab('photos')}>Photos{photoCount != null ? ` (${photoCount})` : ''}</div>
      </div>
      <div className="tabbody flush">
        {tab === 'history' && (
          <div className="tablewrap">
            <table className="grid">
              <thead><tr><th>Date</th><th>Job</th><th>Status</th><th>Customer / PO</th><th className="num">Qty</th><th>Finish</th><th className="num">Price</th><th>Partner</th><th className="num">Cost</th><th className="num">Line total</th></tr></thead>
              <tbody>
                {hist.map(l => (
                  <tr key={l.id} className="click" onClick={() => showJob(l.job_id)}>
                    <td>{dateFmt(l.job.created_at)}</td>
                    <td className="link">{l.job.job_number}</td>
                    <td><Pill status={l.job.status} /></td>
                    <td>{customerById[l.job.customer_id]?.name || '—'}<div className="muted small">PO {l.job.customer_po || 'none'}</div></td>
                    <td className="num">{l.quantity?.toLocaleString()}</td>
                    <td>{l.finish || part.finish || '—'}</td>
                    <td className="num">{unit(l.customer_price)}</td>
                    <td>{vendorById[l.vid]?.name || '—'}</td>
                    <td className="num">{unit(l.vendor_price)}</td>
                    <td className="num">{money(l.quantity * (l.customer_price || 0))}</td>
                  </tr>
                ))}
                {!hist.length && <tr><td colSpan="10"><Empty>This part hasn’t been on any jobs yet.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {/* Photos stay mounted so the count shows on the tab */}
        <div style={{ display: tab === 'photos' ? 'block' : 'none' }}><Photos partId={id} onCount={setPhotoCount} /></div>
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
    customer_id: p?.customer_id ?? customerId ?? '',
    description: p?.description ?? '',
    finish: p?.finish ?? '',
    usual_partner_id: p?.usual_partner_id ?? '',
    last_price: p?.last_price ?? '',
    notes: p?.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const dupe = parts.some(x => x.id !== id && x.part_number.trim().toLowerCase() === f.part_number.trim().toLowerCase() && (x.customer_id || '') === (f.customer_id || ''))
  const valid = f.part_number.trim() && !dupe

  const save = async () => {
    setSaving(true)
    try {
      const saved = await api.savePart(id, {
        ...f,
        customer_id: f.customer_id || null,
        usual_partner_id: f.usual_partner_id || null,
        last_price: f.last_price === '' ? null : Number(f.last_price),
      })
      await reload()
      toast(`Part ${saved.part_number} saved`)
      onClose()
      if (onSaved) onSaved(saved)
      else if (!id) openPanel({ type: 'part', id: saved.id })
    } catch (e) {
      toast('Could not save part: ' + e.message, 'error')
      setSaving(false)
    }
  }

  return (
    <Drawer level={level} title={id ? `Edit part ${p?.part_number}` : 'New part'} onClose={onClose}
      footer={<>
        <button className="btn secondary" onClick={onClose}>Cancel</button>
        <div className="spacer" />
        <button className="btn primary" disabled={!valid || saving} onClick={save}>{saving ? 'Saving…' : 'Save part'}</button>
      </>}>
      <datalist id="finish-list-form">{finishesFrom(data).map(x => <option key={x} value={x} />)}</datalist>
      <div className="formgrid">
        <Field label="Part number" required hint={dupe ? 'This customer already has a part with that number.' : null}><input value={f.part_number} onChange={set('part_number')} autoFocus /></Field>
        <Field label="Customer">
          <select value={f.customer_id} onChange={set('customer_id')}>
            <option value="">No specific customer</option>
            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Description" full><input value={f.description} onChange={set('description')} placeholder="e.g. Bracket, aluminum" /></Field>
        <Field label="Finish spec"><input list="finish-list-form" value={f.finish} onChange={set('finish')} placeholder="e.g. Black anodize" /></Field>
        <Field label="Usual partner">
          <select value={f.usual_partner_id} onChange={set('usual_partner_id')}>
            <option value="">None</option>
            {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
        <Field label="Standard price each" hint="Used for new jobs until the part has been run."><input type="number" step="0.001" inputMode="decimal" value={f.last_price} onChange={set('last_price')} /></Field>
        <Field label="Notes" full><textarea value={f.notes} onChange={set('notes')} placeholder="Masking, racking, packaging…" /></Field>
      </div>
    </Drawer>
  )
}
