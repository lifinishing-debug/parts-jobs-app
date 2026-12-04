import { partNo } from '../lib/partno'
import { useData } from '../lib/data'
import { lineDefaults, finishesFrom } from '../lib/history'
import { custAmt, vendAmt } from '../lib/calc'
import { money, num } from '../lib/format'
import { FinishInput, Icon, PriceInput, Thumb, useUI } from './ui'
import { DueButton } from './DatePicker'

export const blankLine = () => ({
  key: Math.random().toString(36).slice(2), part_id: '', quantity: '1', finish: '', hot: false, issue: false,
  price_type: 'each', customer_price: '', vendor_id: '', cost_type: 'each', vendor_price: '', due_date: '', vendor_due_date: '',
})

export const toRow = l => ({
  part_id: l.part_id,
  quantity: Math.max(1, parseInt(l.quantity) || 1),
  customer_price: num(l.customer_price),
  vendor_price: num(l.vendor_price),
  vendor_id: l.vendor_id || null,
  finish: (l.finish || '').trim() || null,
  hot: !!l.hot,
  issue: !!l.issue,
  price_type: l.price_type || 'each',
  cost_type: l.cost_type === 'lot' ? 'lot' : 'each',
  due_date: l.due_date || null,
  vendor_due_date: l.vendor_due_date || null,
})

const str = v => (v === '' || v === null || v === undefined ? '' : String(v))

/*
  Editable part lines used on the New Job panel and the "Add parts" panel.
  The chosen customer's parts are listed first. Picking a part fills in its prices, main vendor and finish.
*/
export default function LineEditor({ lines, setLines, customerId }) {
  const data = useData()
  const { parts, vendors, partById, mainPhotoByPart } = data
  const { openPanel } = useUI()
  const finishes = finishesFrom(data)

  const mine = parts.filter(p => customerId && p.customer_id === customerId)
  const others = parts.filter(p => !customerId || p.customer_id !== customerId)

  const update = (key, patch) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)))
  const pickPart = (key, partId, part) => {
    const d = lineDefaults(part || partById[partId], data)
    update(key, { part_id: partId, finish: d.finish, vendor_id: d.vendor_id, customer_price: str(d.customer_price), vendor_price: str(d.vendor_price) })
  }
  const newPart = key => openPanel({ type: 'part-form', customerId, onSaved: p => pickPart(key, p.id, p) })

  const rows = lines.map(l => ({ ...l, quantity: parseInt(l.quantity) || 0 }))
  const custTotal = rows.reduce((s, l) => s + custAmt(l), 0)
  const vendTotal = rows.reduce((s, l) => s + vendAmt(l), 0)

  return (
    <div className="lineeditor">
      {lines.map((l, i) => (
        <div className={'lerow' + (l.hot ? ' hot' : '')} key={l.key}>
          <div className="lenum">{i + 1}</div>
          <div className="legrid">
            <div className="field span2">
              <div className="partlabel">
                <label>Part</label>
                <button type="button" className="btn secondary small newpartbtn" onClick={() => newPart(l.key)}><Icon name="plus" size={13} /> New part</button>
              </div>
              <div className="partpick">
                <Thumb photo={mainPhotoByPart[l.part_id]} size={38} />
                <select value={l.part_id} onChange={e => pickPart(l.key, e.target.value)}>
                  <option value="">Choose a part</option>
                  {mine.length > 0 && <optgroup label="This customer’s parts">{mine.map(p => <option key={p.id} value={p.id}>{partNo(p)}</option>)}</optgroup>}
                  <optgroup label={mine.length ? 'Other parts' : 'All parts'}>{others.map(p => <option key={p.id} value={p.id}>{partNo(p)}</option>)}</optgroup>
                </select>
              </div>
            </div>
            <div className="field"><label>Qty (pieces)</label><input type="number" min="1" inputMode="numeric" value={l.quantity} onChange={e => update(l.key, { quantity: e.target.value })} /></div>
            <div className="field"><label>Customer due</label><DueButton className="field" value={l.due_date || null} onChange={v => update(l.key, { due_date: v })} label="" empty="Pick a date" /></div>
            <div className="field span2"><label>Finish</label><FinishInput value={l.finish} options={finishes} onChange={v => update(l.key, { finish: v })} /></div>
            <div className="field span2"><label>Cust Price</label>
              <PriceInput type={l.price_type} onType={v => update(l.key, { price_type: v })} value={l.customer_price} onValue={v => update(l.key, { customer_price: v })} />
            </div>
            <div className="field span2"><label>Vendor</label>
              <select value={l.vendor_id} onChange={e => update(l.key, { vendor_id: e.target.value })}>
                <option value="">None</option>
                {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field span2"><label>Vendor Cost</label>
              <PriceInput type={l.cost_type} onType={v => update(l.key, { cost_type: v })} value={l.vendor_price} onValue={v => update(l.key, { vendor_price: v })} />
            </div>
            <div className="field"><label>Rush / issue</label>
              <label className={'hotcheck' + (l.hot ? ' on' : '')}><input type="checkbox" checked={!!l.hot} onChange={e => update(l.key, { hot: e.target.checked })} /> <Icon name="flame" size={14} /> HOT</label>
              <label className={'issuecheck' + (l.issue ? ' on' : '')}><input type="checkbox" checked={!!l.issue} onChange={e => update(l.key, { issue: e.target.checked })} /> Issue</label>
            </div>
            <div className="field"><label>Vendor due</label><DueButton className="field" value={l.vendor_due_date || null} onChange={v => update(l.key, { vendor_due_date: v })} label="" empty="Pick a date" /></div>
            <div className="field"><label>Vendor Amt</label><div className="readval vc">{money(vendAmt({ ...l, quantity: parseInt(l.quantity) || 0 }))}</div></div>
          </div>
          <div className="leside">
            <div className="muted small">Line</div>
            <b className="cc">{money(custAmt({ ...l, quantity: parseInt(l.quantity) || 0 }))}</b>
            <button className="iconbtn" title="Remove line" onClick={() => setLines(ls => (ls.length > 1 ? ls.filter(x => x.key !== l.key) : [blankLine()]))}><Icon name="trash" size={16} /></button>
          </div>
        </div>
      ))}
      <div className="lefoot">
        <button className="btn ghost" onClick={() => setLines(ls => [...ls, blankLine()])}><Icon name="plus" size={16} /> Add another part</button>
        <div className="spacer" />
        <span className="muted">Cust Total <span className="cc">{money(custTotal)}</span> · Vendor Total <span className="vc">{money(vendTotal)}</span> · Margin <b className="mc">{money(custTotal - vendTotal)}</b></span>
      </div>
      <p className="muted small">To send parts from several jobs on one PO (with or without a lot charge), use Create PO on the vendor’s page or Vendor PO on a job.</p>
    </div>
  )
}
