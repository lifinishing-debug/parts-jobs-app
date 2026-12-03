import { useEffect, useMemo, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, REPEATS, repeatLabel, today, weekDays, weekStart } from '../lib/dates'
import { partLabel, PERSONAL, stageLook, STOP, vendorShort } from '../lib/board'
import { Confirm, HelpButton, HotTag, useUI } from './ui'
import DatePickerButton from './DatePicker'

/*
  Calendar (the office board). Everything here is board-only: moving parts, stages, stops,
  personal items and clearing never change a job, part, price, PO or invoice.
  The one shared thing is HOT, which lives on the job line.
*/
export default function Board() {
  const data = useData()
  const { stages, stageById, stageByKey, lineById, jobById, vendors, vendorById, reload } = data
  const { openPanel, showJob, toast } = useUI()
  const [focus, setFocus] = useState(today())
  const week = weekStart(focus)
  const [items, setItems] = useState(data.bitems)
  const [entries, setEntries] = useState(data.bentries)
  const [menu, setMenu] = useState(null)
  const [picker, setPicker] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const drag = useRef(null)

  useEffect(() => { setItems(data.bitems) }, [data.bitems])
  useEffect(() => { setEntries(data.bentries) }, [data.bentries])

  const days = weekDays(week)
  const marks = useMemo(() => new Set([...items.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...entries.filter(e => !e.repeat).map(e => e.day)]), [items, entries])
  const todayIso = today()
  const daySlots = useMemo(() => Object.fromEntries(data.bdays.map(d => [d.day, d.slots])), [data.bdays])
  const newStage = stageByKey.new

  // Board items with their job line, job and stage
  const rich = items.map(it => {
    const line = lineById[it.job_part_id]
    const job = line && jobById[line.job_id]
    const stage = stageById[it.stage_id] || newStage
    return { ...it, line, job, stage }
  }).filter(x => x.line && x.job)
  const delivered = rich.filter(x => x.loc !== 'cleared' && x.stage?.key === 'done')
  const active = rich.filter(x => x.loc !== 'cleared' && x.stage?.key !== 'done')
  const pool = active.filter(x => x.loc === 'pool' || (x.loc === 'vendor' && !x.vendor_id) || (x.loc === 'day' && !x.day))
  const inVendor = v => active.filter(x => x.loc === 'vendor' && x.vendor_id === v)
  const onDay = d => active.filter(x => x.loc === 'day' && x.day === d)
  const baseEntries = d => entries.filter(e => e.day === d)
  const slotCount = d => {
    const used = [...onDay(d), ...baseEntries(d)].reduce((m, x) => Math.max(m, (x.slot ?? 0) + 1), 0)
    return Math.max(daySlots[d] ?? (isWeekend(d) ? 6 : 12), used)
  }

  const fail = e => { toast('Could not save the board: ' + e.message, 'error'); reload() }

  // Put something at a day/slot. A filled slot, or dropping between two, slides the rest down.
  const placeAt = async (kind, id, day, slot, insert) => {
    const occ = [
      ...onDay(day).filter(x => !(kind === 'item' && x.id === id)).map(x => ({ kind: 'item', id: x.id, slot: x.slot })),
      ...baseEntries(day).filter(e => !(kind === 'entry' && e.id === id)).map(e => ({ kind: 'entry', id: e.id, slot: e.slot })),
    ]
    const shift = insert || occ.some(o => o.slot === slot)
    const moves = shift ? occ.filter(o => o.slot >= slot).map(o => ({ ...o, slot: o.slot + 1 })) : []
    if (id) moves.push({ kind, id, slot })
    const itemMoves = moves.filter(m => m.kind === 'item').map(m => ({ id: m.id, day, slot: m.slot }))
    const entryMoves = moves.filter(m => m.kind === 'entry').map(m => ({ id: m.id, day, slot: m.slot }))
    setItems(xs => xs.map(x => { const m = itemMoves.find(k => k.id === x.id); return m ? { ...x, loc: 'day', day, slot: m.slot, vendor_id: null } : x }))
    setEntries(xs => xs.map(x => { const m = entryMoves.find(k => k.id === x.id); return m ? { ...x, day, slot: m.slot } : x }))
    const need = Math.max(slot, ...moves.map(m => m.slot)) + 1
    try {
      await api.moveSlots(itemMoves, entryMoves)
      if (need > slotCount(day)) await api.setDaySlots(day, need)
      reload()
    } catch (e) { fail(e) }
  }

  const moveItem = async (id, fields) => {
    setItems(xs => xs.map(x => (x.id === id ? { ...x, ...fields } : x)))
    try { await api.boardItem(id, fields); reload() } catch (e) { fail(e) }
  }

  const onDrop = target => ev => {
    ev.preventDefault(); ev.stopPropagation()
    const d = drag.current
    drag.current = null
    if (!d) return
    if (target.day) return placeAt(d.kind, d.id, target.day, target.slot, target.insert)
    if (d.kind !== 'item') return
    if (target.pool) return moveItem(d.id, { loc: 'pool', vendor_id: null, day: null, slot: null })
    if (target.vendor) return moveItem(d.id, { loc: 'vendor', vendor_id: target.vendor, day: null, slot: null })
  }
  const allow = e => e.preventDefault()
  const startDrag = (kind, id) => e => { drag.current = { kind, id }; try { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move' } catch { /* some browsers */ } }

  const addEntry = async fields => {
    const { day, slot, insert } = picker
    setPicker(null)
    try {
      const occ = [...onDay(day).map(x => ({ kind: 'item', id: x.id, slot: x.slot })), ...baseEntries(day).map(e => ({ kind: 'entry', id: e.id, slot: e.slot }))]
      const shift = insert || occ.some(o => o.slot === slot)
      const moves = shift ? occ.filter(o => o.slot >= slot).map(o => ({ ...o, slot: o.slot + 1 })) : []
      await api.moveSlots(moves.filter(m => m.kind === 'item').map(m => ({ id: m.id, day, slot: m.slot })), moves.filter(m => m.kind === 'entry').map(m => ({ id: m.id, day, slot: m.slot })))
      await api.boardEntry(null, { ...fields, day, slot })
      const need = Math.max(slot, ...moves.map(m => m.slot)) + 1
      if (need > slotCount(day)) await api.setDaySlots(day, need)
      reload()
    } catch (e) { fail(e) }
  }

  const removeEntry = e => {
    const go = async () => { setConfirm(null); setEntries(xs => xs.filter(x => x.id !== e.id)); try { await api.deleteBoardEntry(e.id); reload() } catch (err) { fail(err) } }
    if (e.repeat) setConfirm({ title: `Delete “${e.label}”?`, text: `It repeats ${repeatLabel(e.repeat).toLowerCase()}; this deletes every repeat.`, yes: 'Delete', onYes: go })
    else go()
  }

  const setStage = (it, st) => {
    setMenu(null)
    moveItem(it.id, { stage_id: st.id })
  }
  const toggleHot = async it => {
    setMenu(null)
    try { await api.setLineHot(it.line.id, !it.line.hot); reload(); toast(it.line.hot ? 'No longer HOT' : 'Marked HOT everywhere') } catch (e) { fail(e) }
  }
  const clearItems = list => setConfirm({
    title: list.length === 1 ? `Remove “${partLabel(list[0].line, data)}” from the board?` : `Remove all ${list.length} delivered parts from the board?`,
    text: 'This only takes it off the board. The job, the part, its prices, photos and history are not changed.',
    yes: 'Remove from board', danger: true,
    onYes: async () => {
      setConfirm(null)
      const ids = list.map(x => x.id)
      setItems(xs => xs.map(x => (ids.includes(x.id) ? { ...x, loc: 'cleared' } : x)))
      try { for (const id of ids) await api.boardItem(id, { loc: 'cleared' }); reload() } catch (e) { fail(e) }
    },
  })
  const notDelivered = it => moveItem(it.id, { stage_id: (stageByKey.ready || stageByKey.atv || stages.find(s => s.key !== 'new' && s.key !== 'done') || newStage).id })

  const poNum = l => (l.vendor_po_id ? data.pos.find(p => p.id === l.vendor_po_id)?.po_number : null)

  /* ---------- rendering ---------- */
  const PartCard = ({ it, compact, h, fs }) => {
    const L = stageLook(it.stage)
    const open = menu === it.id
    return (
      <div className="bcardwrap">
        <button className="bcard" draggable onDragStart={startDrag('item', it.id)} onClick={() => setMenu(open ? null : it.id)}
          style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style, minHeight: h, fontSize: fs }}
          title={partLabel(it.line, data, { withPo: true }) + ' · ' + L.name}>
          <span className="bcardtext">{partLabel(it.line, data, { withJob: !compact })}</span>
          {poNum(it.line) && <span className="bpo">PO {poNum(it.line)}</span>}
          {it.line.hot && <HotTag />}
        </button>
        {open && (
          <div className="bmenu" onMouseLeave={() => setMenu(null)}>
            <div className="bmenuhead">{partLabel(it.line, data, { withPo: true })}</div>
            {stages.filter(s => s.id !== it.stage?.id).map(s => {
              const S = stageLook(s)
              return <button key={s.id} className="bstage" style={{ background: S.bg, color: S.fg, borderColor: S.border, borderStyle: S.style }} onClick={() => setStage(it, s)}>{s.name}</button>
            })}
            <button className="bstage hot" onClick={() => toggleHot(it)}>{it.line.hot ? 'Remove HOT' : 'Mark HOT'}</button>
            <div className="bmenulinks">
              <button className="btn ghost small" onClick={() => { setMenu(null); showJob(it.job.id) }}>Open job {it.job.job_number}</button>
              <button className="btn ghost small" onClick={() => { setMenu(null); openPanel({ type: 'part', id: it.line.part_id }) }}>Open part</button>
              {it.loc !== 'pool' && <button className="btn ghost small" onClick={() => { setMenu(null); moveItem(it.id, { loc: 'pool', vendor_id: null, day: null, slot: null }) }}>Back to Unassigned</button>}
            </div>
          </div>
        )}
      </div>
    )
  }

  const legend = [...stages.map(s => ({ ...stageLook(s), name: s.name })), { ...STOP, style: 'solid', name: 'Driver stop' }, { ...PERSONAL, style: 'solid', name: 'Personal (office only)' }]

  return (
    <div className="board">
      <div className="pagehead">
        <h1>Calendar</h1>
        <div className="spacer" />
        <a className="btn secondary" href="/driver" target="_blank" rel="noreferrer">Driver view ↗</a>
        <HelpButton title="Calendar help">
          <p>• New job lines land in <b>Unassigned</b>. Drag them wherever they belong.</p>
          <p>• Drag anything anywhere: Unassigned, a vendor box, or any calendar slot. Dropping on a filled slot, or on the thin line between two, slides the others down. Empty slots stay as spacing.</p>
          <p>• Click an empty slot, or the + that appears between two, to add a <b>stop</b> (a vendor or a custom stop) or a <b>personal item</b> that can repeat. The driver sees stops and parts in slot order, never Unassigned or personal items.</p>
          <p>• Click a part to pick its stage (names and colors are set in Settings), mark it HOT, or open its job or part. Colors only change this way.</p>
          <p>• Delivered parts go to the Delivered list. “Not delivered” puts one back; “Clear” removes it from the board after asking.</p>
          <p>• Click the <b>Week of …</b> date to open a month calendar and jump to any day. Days with something on them have a dot.</p>
          <p>• The board is separate from the rest of the app: nothing here changes a job, part, price, PO or invoice. Only HOT is shared.</p>
        </HelpButton>
      </div>

      <div className="blegend">
        {legend.map(l => <span key={l.name} style={{ background: l.bg, color: l.fg, borderColor: l.border, borderStyle: l.style }}>{l.name}</span>)}
        <span className="hotleg">HOT</span>
      </div>

      <section className="bpool" onDragOver={allow} onDrop={onDrop({ pool: true })}>
        <div className="bpoolhead"><b>Unassigned</b> <span className="muted small">New parts from jobs land here. Drag them wherever they belong.</span></div>
        <div className="bpoolcards">
          {pool.map(it => <div key={it.id} className="bpoolitem"><PartCard it={it} /></div>)}
          {!pool.length && <span className="muted small">Nothing unassigned.</span>}
        </div>
      </section>

      <section className="card bcal">
        <div className="bcalhead">
          <DatePickerButton label={`Week of ${longDay(week)}`} value={focus} week marks={marks} onPick={setFocus} />
          <div className="spacer" />
          <button className="btn secondary small" onClick={() => setFocus(addDays(focus, -7))}>‹ Prev</button>
          <button className="btn secondary small" onClick={() => setFocus(today())}>This week</button>
          <button className="btn secondary small" onClick={() => setFocus(addDays(focus, 7))}>Next ›</button>
        </div>
        <div className="bdays">
          {days.map(day => {
            const n = slotCount(day)
            const h = Math.max(18, 28 - Math.max(0, n - 12) * 1.5)
            const fs = h < 22 ? 11 : 12
            const grid = Array.from({ length: n }, () => null)
            onDay(day).forEach(it => { if (it.slot != null && it.slot < n) grid[it.slot] = { kind: 'item', it } })
            baseEntries(day).forEach(e => { if (e.slot < n) grid[e.slot] = { kind: 'entry', e } })
            entries.filter(e => e.day !== day && e.repeat && occursOn(e, day)).forEach(e => {
              let i = e.slot
              while (i < grid.length && grid[i]) i++
              if (i >= grid.length) grid.push(null)
              grid[i] = { kind: 'entry', e, repeatOf: true }
            })
            return (
              <div key={day} className={'bday' + (isWeekend(day) ? ' wkend' : '') + (day === todayIso ? ' today' : '')}>
                <div className="bdayhead">{dow(day)} {md(day)}{day === todayIso ? ' · Today' : ''}</div>
                {grid.map((cell, i) => (
                  <div key={i}>
                    {i > 0 && (
                      <div className="bgap" onDragOver={allow} onDrop={onDrop({ day, slot: i, insert: true })}>
                        <button className="bgapbtn" aria-label="Add between" onClick={() => setPicker({ day, slot: i, insert: true })}>+</button>
                      </div>
                    )}
                    <div className="bslot" onDragOver={allow} onDrop={onDrop({ day, slot: i })} style={{ minHeight: h }}>
                      {!cell && <button className="bempty" style={{ height: h }} onClick={() => setPicker({ day, slot: i })} aria-label={`Add a stop, slot ${i + 1}`}>{isWeekend(day) ? '' : i + 1}</button>}
                      {cell?.kind === 'item' && <PartCard it={cell.it} compact h={h} fs={fs} />}
                      {cell?.kind === 'entry' && (() => {
                        const e = cell.e
                        const C = e.kind === 'personal' ? PERSONAL : STOP
                        const v = vendorById[e.vendor_id]
                        return (
                          <div className="bentry" draggable onDragStart={startDrag('entry', e.id)} style={{ background: C.bg, color: C.fg, borderColor: C.border, minHeight: h, fontSize: fs }}
                            title={e.kind === 'personal' ? 'Personal (office only)' : 'Driver stop'}>
                            <span className="bcardtext">{v ? vendorShort(v) : e.label}</span>
                            {e.repeat && <span className="brep">↻ {repeatLabel(e.repeat)}</span>}
                            <button aria-label="Remove" onClick={() => removeEntry(e)}>×</button>
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                ))}
                <button className="bmore" onClick={async () => { try { await api.setDaySlots(day, n + 3); reload() } catch (e) { fail(e) } }}>+ more slots</button>
              </div>
            )
          })}
        </div>
      </section>

      <div className="blower">
        <div className="bvendors">
          {vendors.map(v => {
            const list = inVendor(v.id)
            return (
              <section key={v.id} className="card bvendor" onDragOver={allow} onDrop={onDrop({ vendor: v.id })}>
                <div className="bvendorhead"><b>{vendorShort(v)}</b>{v.short_name && <span>{v.name}</span>}<em>{list.length ? `${list.length} parts` : ''}</em></div>
                <div className="bvendorbody">
                  {list.map(it => <PartCard key={it.id} it={it} />)}
                  {!list.length && <span className="muted small">Drop parts here.</span>}
                </div>
              </section>
            )
          })}
        </div>
        <section className="card bdelivered">
          <div className="cardhead">Delivered<div className="spacer" />{delivered.length > 0 && <button className="btn ghost small" onClick={() => clearItems(delivered)}>Clear all</button>}</div>
          <div className="bdeliveredlist">
            {delivered.map(it => (
              <div key={it.id} className="bdone">
                <span>✓ {partLabel(it.line, data, { withPo: true })}</span>
                <button className="btn ghost small" onClick={() => notDelivered(it)}>Not delivered</button>
                <button className="btn ghost small" onClick={() => clearItems([it])}>Clear</button>
              </div>
            ))}
            {!delivered.length && <div className="muted small" style={{ padding: 10 }}>Nothing waiting to be cleared.</div>}
          </div>
        </section>
      </div>

      {picker && <StopPicker where={`${longDay(picker.day)}, ${picker.insert ? `between ${picker.slot} and ${picker.slot + 1}` : `slot ${picker.slot + 1}`}`} vendors={vendors} onAdd={addEntry} onClose={() => setPicker(null)} />}
      {confirm && <Confirm {...confirm} onNo={() => setConfirm(null)} />}
    </div>
  )
}

function StopPicker({ where, vendors, onAdd, onClose }) {
  const [custom, setCustom] = useState('')
  const [personal, setPersonal] = useState('')
  const [repeat, setRepeat] = useState('')
  return (
    <div className="overlay center" style={{ zIndex: 80 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-label="Add a stop">
        <h3>+ Stop</h3>
        <div className="muted small" style={{ marginTop: -6, marginBottom: 10 }}>{where}</div>
        <div className="pickgrid">
          {vendors.map(v => (
            <button key={v.id} className="pickvendor" onClick={() => onAdd({ kind: 'stop', vendor_id: v.id, label: v.name })}>
              <b>{vendorShort(v)}</b>{v.short_name && <span>{v.name}</span>}
            </button>
          ))}
        </div>
        <label className="picklabel" htmlFor="customstop">Custom stop</label>
        <div className="withbtn">
          <input id="customstop" className="plaininput" value={custom} onChange={e => setCustom(e.target.value)} placeholder="e.g. Bank, Home Depot"
            onKeyDown={e => { if (e.key === 'Enter' && custom.trim()) onAdd({ kind: 'stop', label: custom.trim() }) }} />
          <button className="btn primary" disabled={!custom.trim()} onClick={() => onAdd({ kind: 'stop', label: custom.trim() })}>Add</button>
        </div>
        <label className="picklabel" htmlFor="personal" style={{ color: '#6b3410' }}>Personal (office only, the driver never sees it)</label>
        <input id="personal" className="plaininput" value={personal} onChange={e => setPersonal(e.target.value)} placeholder="e.g. Call oil van" style={{ borderColor: '#f4b183' }} />
        <div className="withbtn" style={{ marginTop: 6 }}>
          <select className="plaininput" value={repeat} onChange={e => setRepeat(e.target.value)}>
            {REPEATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn" style={{ background: '#e07b39', color: '#fff' }} disabled={!personal.trim()} onClick={() => onAdd({ kind: 'personal', label: personal.trim(), repeat })}>Add</button>
        </div>
        <button className="btn secondary" style={{ width: '100%', justifyContent: 'center', marginTop: 14 }} onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}

