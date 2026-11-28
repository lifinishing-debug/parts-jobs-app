import { useData } from '../lib/data'
import { lineDefaults, finishesFrom } from '../lib/history'
import { money, num } from '../lib/format'
import { Icon, useUI } from './ui'

export const blankLine = () => ({ key: Math.random().toString(36).slice(2), part_id: '', quantity: '1', customer_price: '', vendor_price: '', vendor_id: '', finish: '' })

export const toRow = l => ({
  part_id: l.part_id,
  quantity: Math.max(1, parseInt(l.quantity) || 1),
  customer_price: num(l.customer_price),
  vendor_price: num(l.vendor_price),
  vendor_id: l.vendor_id || null,
  finish: (l.finish || '').trim() || null,
})

/*
  Editable part lines used on the New Job panel and the "Add parts" panel.
  Parts for the chosen customer are listed first. Picking a part fills in its last prices, vendor and finish.
*/
export default function LineEditor({ lines, setLines, customerId, partnerId }) {
  const data = useData()
  const { parts, vendors, partById } = data
  const { openPanel } = useUI()
  const finishes = finishesFrom(data)

  const mine = parts.filter(p => customerId && p.customer_id === customerId)
  const others = parts.filter(p => !customerId || p.customer_id !== customerId)

  const update = (key, patch) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)))
  const pickPart = (key, partId) => {
    const d = lineDefaults(partById[partId], data, partnerId)
    update(key, { part_id: partId, ...d, customer_price: d.customer_price === '' ? '' : String(d.customer_price), vendor_price: d.vendor_price === '' ? '' : String(d.vendor_price) })
  }
  const newPart = key =>
    openPanel({ type: 'part-form', customerId, onSaved: p => pickPart(key, p.id) })

  const custTotal = lines.reduce((s, l) => s + (parseInt(l.quantity) || 0) * num(l.customer_price), 0)
  const vendTotal = lines.reduce((s, l) => s + (parseInt(l.quantity) || 0) * num(l.vendor_price), 0)

  return (
    <div className="lineeditor">
      <datalist id="finish-list">{finishes.map(f => <option key={f} value={f} />)}</datalist>
      {lines.map((l, i) => (
        <div className="lerow" key={l.key}>
          <div className="lenum">{i + 1}</div>
          <div className="legrid">
            <div className="field span2">
              <label>Part</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select value={l.part_id} onChange={e => (e.target.value === '__new' ? newPart(l.key) : pickPart(l.key, e.target.value))} style={{ flex: 1 }}>
                  <option value="">Choose a part</option>
                  {mine.length > 0 && <optgroup label="This customer's parts">{mine.map(p => <option key={p.id} value={p.id}>{p.part_number}{p.description ? ' · ' + p.description : ''}</option>)}</optgroup>}
                  <optgroup label={mine.length ? 'Other parts' : 'All parts'}>{others.map(p => <option key={p.id} value={p.id}>{p.part_number}{p.description ? ' · ' + p.description : ''}</option>)}</optgroup>
                  <option value="__new">+ New part…</option>
                </select>
              </div>
            </div>
            <div className="field"><label>Qty</label><input type="number" min="1" inputMode="numeric" value={l.quantity} onChange={e => update(l.key, { quantity: e.target.value })} /></div>
            <div className="field"><label>Finish</label><input list="finish-list" value={l.finish} onChange={e => update(l.key, { finish: e.target.value })} placeholder="e.g. Black anodize" /></div>
            <div className="field"><label>Price each</label><input type="number" step="0.001" inputMode="decimal" value={l.customer_price} onChange={e => update(l.key, { customer_price: e.target.value })} placeholder="0.00" /></div>
            <div className="field"><label>Partner</label>
              <select value={l.vendor_id} onChange={e => update(l.key, { vendor_id: e.target.value })}>
                <option value="">None</option>
                {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Partner cost each</label><input type="number" step="0.001" inputMode="decimal" value={l.vendor_price} onChange={e => update(l.key, { vendor_price: e.target.value })} placeholder="0.00" /></div>
            <div className="field"><label>Line total</label><div className="ro">{money((parseInt(l.quantity) || 0) * num(l.customer_price))}</div></div>
          </div>
          <button className="iconbtn" title="Remove line" onClick={() => setLines(ls => (ls.length > 1 ? ls.filter(x => x.key !== l.key) : [blankLine()]))}><Icon name="trash" size={16} /></button>
        </div>
      ))}
      <div className="lefoot">
        <button className="btn ghost" onClick={() => setLines(ls => [...ls, blankLine()])}><Icon name="plus" size={16} /> Add another part</button>
        <div className="spacer" />
        <span className="muted">Customer {money(custTotal)} · Partner {money(vendTotal)} · Margin <b>{money(custTotal - vendTotal)}</b></span>
      </div>
    </div>
  )
}
