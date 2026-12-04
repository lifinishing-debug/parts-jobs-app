import { useEffect, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, today, weekDays, weekStart } from '../lib/dates'
import { entryLook, partLabel, stageLook, vendDueOf, vendorShort } from '../lib/board'
import { HelpButton, HotTag, Icon, Thumb } from './ui'
import DatePickerButton from './DatePicker'
import SharedNotes, { LiveDot } from './SharedNotes'
import { MobilePage, Sheet, Tab } from './Mobile'

// Color for the stripe on a card (white stages get grey so the stripe still shows)
const lightness = hex => { const h = (hex || '#fff').replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
const stripe = L => (lightness(L.bg) > 0.85 ? '#aeaeb2' : L.bg)

/*
  Driver view (phone). Shows stops and parts in slot order for a day, and what is at each vendor.
  The driver can change a part's stage (its color) and tap a part for its details and photos.
  Never shows prices, Unassigned or personal items, and can't change anything else.
*/
export default function Driver() {
  const data = useData()
  const [tab, setTab] = useState('day')
  const [day, setDay] = useState(today())
  const [photo, setPhoto] = useState(null)
  const [open, setOpen] = useState(null) // board item id whose details are showing
  const [saving, setSaving] = useState(false)
  const [undo, setUndo] = useState(null) // { id, prev, text } after a swipe, for a few seconds
  const undoTimer = useRef(null)
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  const [stopOpen, setStopOpen] = useState(null) // { id, day } of the stop whose details are showing

  if (!data.loaded) return <div className="mob"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="mob"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const { stageById, stageByKey, lineById, jobById, vendors, vendorById, mainPhotoByPart } = data
  const items = data.bitems.map(it => {
    const line = lineById[it.job_part_id]
    return { ...it, line, job: line && jobById[line.job_id], stage: stageById[it.stage_id] || stageByKey.new }
  }).filter(x => x.line && x.job && x.loc !== 'cleared' && x.loc !== 'pool')
  // Delivered parts stay on their day (so the driver sees what he marked) but leave the vendor lists
  const atVendor = items.filter(x => x.stage?.key !== 'done')

  const thisWeek = weekStart(today())
  const weekOf = weekStart(day)
  const days = weekDays(weekOf)

  const scheduleFor = d => {
    const rows = [
      ...items.filter(x => x.loc === 'day' && x.day === d).map(x => ({ slot: x.slot ?? 0, kind: 'part', x })),
      ...data.bentries.filter(e => e.kind === 'stop' && occursOn(e, d)).map(e => ({ slot: e.slot ?? 0, kind: 'stop', e })),
    ]
    return rows.sort((a, b) => a.slot - b.slot)
  }

  // Status order for swipes: every status except New, in the order set in Settings
  const flow = data.stages.filter(s => s.key !== 'new')
  const doneStage = stageByKey.done
  const nextOf = st => {
    const i = flow.findIndex(s => s.id === st?.id)
    const n = flow[i + 1] || (i < 0 ? flow[0] : null)
    return n && n.key !== 'done' ? n : null
  }
  const swipeTo = async (x, st) => {
    const prev = x.stage
    try {
      await api.boardItem(x.id, { stage_id: st.id })
      await data.reload()
      clearTimeout(undoTimer.current)
      setUndo({ id: x.id, prev: prev?.id, text: `${data.partById[x.line.part_id]?.part_number || 'Part'} → ${st.name}` })
      undoTimer.current = setTimeout(() => setUndo(null), 5000)
    } catch (e) { alert('Could not save: ' + e.message) }
  }
  const undoSwipe = async () => {
    const u = undo
    clearTimeout(undoTimer.current); setUndo(null)
    if (!u?.prev) return
    try { await api.boardItem(u.id, { stage_id: u.prev }); await data.reload() } catch (e) { alert('Could not undo: ' + e.message) }
  }

  const PartRow = ({ x, num }) => {
    const L = stageLook(x.stage)
    const ph = mainPhotoByPart[x.line.part_id]
    const next = nextOf(x.stage)
    const canDeliver = doneStage && x.stage?.key !== 'done'
    return (
      <SwipeCard
        onTap={() => setOpen(x.id)}
        right={next && { look: stageLook(next), label: next.name, go: () => swipeTo(x, next) }}
        left={canDeliver && { look: stageLook(doneStage), label: doneStage.name, go: () => swipeTo(x, doneStage) }}
      >
        <div className="mcard tap" style={{ '--stripe': stripe(L) }}>
          {num != null && <span className="mnum">{num}</span>}
          <Thumb photo={ph} size={46} />
          <div className="mcardtext">
            <b>{partLabel(x.line, data, { withJob: false })}</b>
            <span className="mpill" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>{x.stage?.key === 'done' ? '✓ ' : ''}{L.name}</span>
          </div>
          {x.line.hot && <HotTag />}
          <span className="mchev" aria-hidden="true">›</span>
        </div>
      </SwipeCard>
    )
  }

  const sched = scheduleFor(day)
  const marks = new Set([...items.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...data.bentries.filter(e => e.kind === 'stop' && !e.repeat).map(e => e.day)])

  return (
    <MobilePage
      eyebrow="LIF Driver"
      title={tab === 'day' ? 'Schedule' : 'Vendors'}
      left={<LiveDot />}
      right={<HelpButton round title="Driver help">
          <p>• <b>Schedule</b> shows your stops for the chosen day, in order. Light blue is a stop; parts show in the color the office gave them.</p>
          <p>• Tap the week button to open a month calendar and pick any day (days with stops have a dot). Use ‹ › to move a week at a time, then tap a day.</p>
          <p>• <b>Vendors</b> shows what is at each vendor right now.</p>
          <p>• Tap a part to see its details and photos, and to change its <b>status</b> (color). Tap a photo to see it larger.</p>
          <p>• <b>Swipe a part</b> to change it fast: swipe <b>right</b> for the next status, swipe <b>left</b> to mark it <b>Delivered</b>. An <b>Undo</b> button shows for a few seconds after each swipe.</p>
          <p>• Tap a stop to see its description. You can add to it or change it.</p>
          <p>• To close a details panel, tap ×, tap outside it, or drag it down.</p>
          <p>• Use the buttons at the bottom to switch between <b>Schedule</b>, <b>Vendors</b> and <b>Notes</b>.</p>
          <p>• <b>Notes</b> is a notepad shared with the office. A dot means the office wrote something new.</p>
          <p>• The moon / sun button at the top switches between dark and light. It starts out matching your phone’s setting.</p>
          <p>• You can change a part’s status, a stop’s description and the shared notes. Call the office for anything else.</p>
        </HelpButton>}
      tabs={<>
        <Tab icon="calendar" label="Schedule" on={tab === 'day'} onClick={() => { setTab('day'); window.scrollTo(0, 0) }} />
        <Tab icon="vendors" label="Vendors" on={tab === 'vendors'} onClick={() => { setTab('vendors'); window.scrollTo(0, 0) }} />
        <SharedNotes who="Driver" tab />
      </>}
    >
      {tab === 'day' && (
        <>
          <div className="mweek">
            <button aria-label="Previous week" className="mround" onClick={() => setDay(addDays(day, -7))}><Icon name="back" size={18} /></button>
            <DatePickerButton className="mweekpick" label={weekOf === thisWeek ? 'This week' : weekOf === addDays(thisWeek, 7) ? 'Next week' : `Week of ${md(weekOf)}`} value={day} week marks={marks} onPick={setDay} />
            <button aria-label="Next week" className="mround flip" onClick={() => setDay(addDays(day, 7))}><Icon name="back" size={18} /></button>
            {day !== today() && <button className="mtoday" onClick={() => setDay(today())}>Today</button>}
          </div>
          <div className="mdays">
            {days.map(d => {
              const n = scheduleFor(d).length
              return (
                <button key={d} className={(d === day ? 'on ' : '') + (isWeekend(d) ? 'wk ' : '') + (d === today() ? 'now' : '')} onClick={() => setDay(d)}>
                  <span>{dow(d).slice(0, 3)}</span><b>{Number(d.slice(8))}</b>
                  <i className={n ? '' : 'none'}>{n || ''}</i>
                </button>
              )
            })}
          </div>
          <div className="msection">{longDay(day)}{day === today() ? ' · Today' : ''}</div>
          {sched.map((r, i) => r.kind === 'stop'
            ? (
              <div key={'s' + r.e.id + i} className="mcard tap stop" role="button" tabIndex={0} onClick={() => setStopOpen({ id: r.e.id, day })} style={{ '--stripe': entryLook(r.e).border }}>
                <span className="mnum">{i + 1}</span>
                <span className="mstopicon" style={{ background: entryLook(r.e).bg, color: entryLook(r.e).fg }}><Icon name="vendors" size={20} /></span>
                <div className="mcardtext">
                  <b>{r.e.label || vendorById[r.e.vendor_id]?.name || 'Stop'}</b>
                  <small>{(r.e.slot ?? 0) < 0 ? 'All day · ' : ''}Stop{r.e.notes ? ` · ${r.e.notes}` : ''}</small>
                </div>
                <span className="mchev" aria-hidden="true">›</span>
              </div>
            )
            : <PartRow key={'p' + r.x.id} x={r.x} num={i + 1} />)}
          {!sched.length && <div className="mempty"><Icon name="calendar" size={30} /><div>Nothing scheduled.</div></div>}
        </>
      )}

      {tab === 'vendors' && vendors.map(v => {
        const list = atVendor.filter(x => x.loc === 'vendor' && x.vendor_id === v.id)
        return (
          <section key={v.id} className="mgroup">
            <div className="msection">{v.name}{v.short_name && v.short_name !== v.name ? <small> ({vendorShort(v)})</small> : null}<em>{list.length}</em></div>
            {list.map(x => <PartRow key={x.id} x={x} />)}
            {!list.length && <div className="mnone">Nothing here.</div>}
          </section>
        )
      })}

      {open && (() => {
        const x = items.find(i => i.id === open)
        if (!x) return null
        const part = data.partById[x.line.part_id]
        const cust = data.customerById[x.job.customer_id]
        const v = vendorById[x.line.vid]
        const po = x.line.vendor_po_id && data.pos.find(p => p.id === x.line.vendor_po_id)
        const pics = data.photos.filter(p => p.part_id === x.line.part_id)
        const vd = vendDueOf(x.line)
        const setStage = async st => {
          if (saving || st.id === x.stage?.id) return
          setSaving(true)
          try { await api.boardItem(x.id, { stage_id: st.id }); await data.reload() } catch (e) { alert('Could not save: ' + e.message) }
          setSaving(false)
        }
        return (
          <Sheet onClose={() => setOpen(null)} label="Part details" title={part?.part_number} extra={x.line.hot && <HotTag />}>
              <div className="drvfacts">
                <div><span>Customer</span>{cust?.name || '—'}</div>
                <div><span>Quantity</span>{x.line.quantity?.toLocaleString()} pcs</div>
                <div><span>Finish</span>{x.line.finish || part?.finish || '—'}</div>
                <div><span>Vendor</span>{v?.name || '—'}{po ? ` · PO ${po.po_number}` : ''}</div>
                <div><span>Vendor due</span>{vd ? md(vd) : '—'}</div>
                {part?.notes && <div><span>Notes</span>{part.notes}</div>}
              </div>
              <div className="drvlbl">Status</div>
              <div className="drvstages">
                {data.stages.filter(s => s.key !== 'new').map(s => {
                  const S = stageLook(s)
                  const on = s.id === x.stage?.id
                  return (
                    <button key={s.id} className={'drvstage' + (on ? ' on' : '')} disabled={saving} onClick={() => setStage(s)}
                      style={{ background: S.bg, color: S.fg, borderColor: on ? '#1a73e8' : S.border, borderStyle: S.style }}>
                      {on ? '✓ ' : ''}{s.name}
                    </button>
                  )
                })}
              </div>
              {pics.length > 0 && <>
                <div className="drvlbl">Photos</div>
                <div className="phgrid">
                  {pics.map(p => (
                    <button key={p.id} className="phcell" onClick={() => setPhoto(p)} aria-label="Open photo">
                      <img src={p.thumb_path || p.storage_path} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              </>}
          </Sheet>
        )
      })()}

      {undo && (
        <div className="mundo" role="status">
          <span>{undo.text}</span>
          <button onClick={undoSwipe}>Undo</button>
        </div>
      )}

      {stopOpen && <StopSheet id={stopOpen.id} day={stopOpen.day} onClose={() => setStopOpen(null)} />}

      {photo && (
        <div className="lightbox" onClick={() => setPhoto(null)}>
          <img src={photo.storage_path} alt="Part" />
          <button aria-label="Close">×</button>
        </div>
      )}
    </MobilePage>
  )
}

/* A stop's details; the driver can write or change its description */
function StopSheet({ id, day, onClose }) {
  const { bentries, vendorById, reload } = useData()
  const e = bentries.find(x => x.id === id)
  const [text, setText] = useState(e?.notes || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!e) return null
  const v = vendorById[e.vendor_id]
  const addr = v ? [v.address, [v.city, v.state, v.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''
  const save = async () => {
    setBusy(true); setErr('')
    try { await api.boardEntry(e.id, { notes: text.trim() || null }); await reload(); onClose() } catch (x) { setErr('Could not save: ' + x.message); setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} label="Stop details" title={e.label || v?.name || 'Stop'}>
        <div className="drvfacts">
          <div><span>Day</span>{longDay(day)}{(e.slot ?? 0) < 0 ? ' · all day' : ''}</div>
          {v && addr && <div><span>Address</span><a className="link" href={`https://maps.google.com/?q=${encodeURIComponent(addr)}`} target="_blank" rel="noreferrer">{addr}</a></div>}
          {v?.phone && <div><span>Phone</span><a className="link" href={`tel:${v.phone}`}>{v.phone}</a></div>}
          {e.repeat && <div><span>Repeats</span>Yes. The description is the same on every repeat.</div>}
        </div>
        <div className="drvlbl">Description</div>
        <textarea className="notesarea" style={{ minHeight: 120 }} value={text} onChange={ev => setText(ev.target.value)} placeholder="Add a description for this stop" />
        {err && <div className="noteserr small">{err}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button className="btn secondary" style={{ flex: 1, justifyContent: 'center', height: 46 }} onClick={onClose}>Cancel</button>
          <button className="btn primary" style={{ flex: 1, justifyContent: 'center', height: 46 }} disabled={busy || text === (e.notes || '')} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
    </Sheet>
  )
}

/*
  A card you can swipe sideways. Swipe right = `right` action, swipe left = `left` action.
  Drag past about a third of the card (or flick) to do it; otherwise it springs back.
  Up/down still scrolls the page normally.
*/
function SwipeCard({ onTap, left, right, children }) {
  const ref = useRef(null)
  const g = useRef(null)
  const [dx, setDx] = useState(0)
  const [anim, setAnim] = useState(false)
  const [busy, setBusy] = useState(false)

  const down = e => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return
    g.current = { x: e.clientX, y: e.clientY, t: Date.now(), mode: null, id: e.pointerId, el: e.currentTarget }
    setAnim(false)
  }
  const move = e => {
    const s = g.current
    if (!s) return
    const mx = e.clientX - s.x, my = e.clientY - s.y
    if (!s.mode) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      s.mode = Math.abs(mx) > Math.abs(my) * 1.3 ? 'swipe' : 'scroll'
      if (s.mode === 'swipe') s.el?.setPointerCapture?.(s.id)
    }
    if (s.mode !== 'swipe') return
    let v = mx
    if ((v > 0 && !right) || (v < 0 && !left)) v = v / 5 // resist when there's nothing that way
    setDx(v)
  }
  const up = () => {
    const s = g.current
    g.current = null
    if (!s) return
    if (!s.mode) { onTap?.(); return }
    if (s.mode !== 'swipe') return
    const w = ref.current?.offsetWidth || 320
    const fast = Math.abs(dx) > 60 && Date.now() - s.t < 250
    const act = dx > 0 ? right : left
    setAnim(true)
    if (act && (Math.abs(dx) > w * 0.33 || fast)) {
      setBusy(true)
      setDx(dx > 0 ? w : -w)
      if (navigator.vibrate) navigator.vibrate(12)
      setTimeout(async () => { await act.go(); setDx(0); setBusy(false) }, 180)
    } else setDx(0)
  }
  const cancel = () => { g.current = null; setAnim(true); setDx(0) }

  const show = dx > 0 ? right : dx < 0 ? left : null
  const w = ref.current?.offsetWidth || 320
  const armed = show && Math.abs(dx) > w * 0.33
  return (
    <div className="mswipe" ref={ref}>
      {show && (
        <div className={'mswipebg ' + (dx > 0 ? 'toright' : 'toleft') + (armed ? ' armed' : '')}
          style={{ background: show.look.bg, color: show.look.fg, boxShadow: `inset 0 0 0 2px ${show.look.border}`, borderStyle: show.look.style }}>
          <span>{dx > 0 ? `${show.label} →` : `← ${show.label}`}</span>
        </div>
      )}
      <div className={'mswipefront' + (anim ? ' anim' : '')} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        role="button" tabIndex={0}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
        onKeyDown={e => { if (e.key === 'Enter') onTap?.() }}>
        {children}
      </div>
    </div>
  )
}
