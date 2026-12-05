import { CardHistory } from './CardHistory'
import { partNo } from '../lib/partno'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, parse, repeatLabel, repeatOptions, today, weekDays, weekStart } from '../lib/dates'
import { custDueOf, entryLook, GCOLORS, groupByJob, groupLook, jobLabel, MAINT, PERSONAL, stageLook, STOP, vendDueOf, vendorShort } from '../lib/board'
import { money0 } from '../lib/format'
import { Confirm, HelpButton, HotTag, Icon, IssueTag, useUI, VendorOptions } from './ui'
import DatePickerButton from './DatePicker'
import SharedNotes, { LiveDot } from './SharedNotes'

/*
  Calendar (the office board). Everything here is board-only: moving parts, stages, stops,
  personal items and clearing never change a job, part, price, PO or invoice.
  The one shared thing is HOT, which lives on the job line.
*/
export default function Board() {
  const data = useData()
  const { stages, stageById, stageByKey, lineById, jobById, vendors, vendorById, customerById, reload } = data
  const { openPanel, showJob, toast } = useUI()
  const [focus, setFocus] = useState(today())
  const week = weekStart(focus)
  const [items, setItems] = useState(data.bitems)
  const [entries, setEntries] = useState(data.bentries)
  const [menu, setMenu] = useState(null)        // { key, rect } of the job card whose pop-up is open
  const [editor, setEditor] = useState(null)    // quick-create / edit pop-up
  const [confirm, setConfirm] = useState(null)
  const [scope, setScope] = useState(null)      // "this / following / all" question for repeating items
  const [side, setSide] = useState(() => { try { return localStorage.getItem('calSide') !== '0' } catch { return true } })
  const drag = useRef(null)

  useEffect(() => { setItems(data.bitems) }, [data.bitems])
  useEffect(() => { setEntries(data.bentries) }, [data.bentries])
  const toggleSide = () => setSide(v => { try { localStorage.setItem('calSide', v ? '0' : '1') } catch { /* ignore */ } return !v })

  const days = weekDays(week)
  const todayIso = today()
  const marks = useMemo(() => new Set([...items.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...entries.filter(e => !e.repeat).map(e => e.day)]), [items, entries])
  const daySlots = useMemo(() => Object.fromEntries(data.bdays.map(d => [d.day, d.slots])), [data.bdays])
  const newStage = stageByKey.new

  // Small summary: all open jobs and their customer total
  const openJobs = data.jobs.filter(j => j.status === 'open')
  const openTotal = openJobs.reduce((s, j) => s + (Number(j.customer_total) || 0), 0)

  // Board items with their job line, job and stage
  const rich = items.map(it => {
    const line = lineById[it.job_part_id]
    const job = line && jobById[line.job_id]
    const stage = stageById[it.stage_id] || newStage
    return { ...it, line, job, stage }
  }).filter(x => x.line && x.job)
  // A job only moves to Delivered when every one of its parts on the calendar is delivered;
  // until then delivered parts stay on their cards. Delivered shows one card per job.
  const onBoard = rich.filter(x => x.loc !== 'cleared')
  const jobAllDone = new Map()
  onBoard.forEach(x => jobAllDone.set(x.job.id, (jobAllDone.get(x.job.id) ?? true) && x.stage?.key === 'done'))
  const delivered = onBoard.filter(x => jobAllDone.get(x.job.id))
  const deliveredGroups = groupByJob(delivered, { byVendor: false })
  const active = onBoard.filter(x => !jobAllDone.get(x.job.id))
  const pool = active.filter(x => x.loc === 'pool' || (x.loc === 'vendor' && !x.vendor_id) || (x.loc === 'day' && !x.day))
  const inVendor = v => active.filter(x => x.loc === 'vendor' && x.vendor_id === v)
  const onDay = d => active.filter(x => x.loc === 'day' && x.day === d)
  const isAllDay = e => (e.slot ?? 0) < 0
  const baseEntries = d => entries.filter(e => e.day === d && !isAllDay(e) && occursOn(e, d))
  const allDayOn = d => entries.filter(e => isAllDay(e) && occursOn(e, d))
  const dayGroups = d => groupByJob(onDay(d))
  const slotCount = d => {
    const used = [...dayGroups(d), ...entries.filter(e => e.day === d)].reduce((m, x) => Math.max(m, (x.slot ?? 0) + 1), 0)
    return Math.max(daySlots[d] ?? (isWeekend(d) ? 6 : 12), used)
  }
  // Maintenance reminders (office only) on their "next due" day
  const maintOn = d => data.maint.filter(m => m.next_due === d && !m.next_done)

  const fail = e => { toast('Could not save the calendar: ' + e.message, 'error'); reload() }

  // Make room at a slot: a filled slot (or "insert between") slides the rest down
  const makeRoom = (day, slot, insert, except) => {
    const occ = [
      ...dayGroups(day).filter(g => !(except?.kind === 'group' && g.ids.some(id => except.ids.includes(id)))).map(g => ({ kind: 'group', ids: g.ids, slot: g.slot })),
      ...entries.filter(e => e.day === day).filter(e => !(except?.kind === 'entry' && e.id === except.id)).map(e => ({ kind: 'entry', id: e.id, slot: e.slot })),
    ]
    const shift = insert || occ.some(o => o.slot === slot)
    return shift ? occ.filter(o => o.slot >= slot).map(o => ({ ...o, slot: o.slot + 1 })) : []
  }
  const applyMoves = async (day, moves, slot) => {
    const itemMoves = moves.filter(m => m.kind === 'group').flatMap(m => m.ids.map(id => ({ id, day, slot: m.slot })))
    const entryMoves = moves.filter(m => m.kind === 'entry').map(m => ({ id: m.id, day, slot: m.slot }))
    setItems(xs => xs.map(x => { const m = itemMoves.find(k => k.id === x.id); return m ? { ...x, loc: 'day', day, slot: m.slot, vendor_id: null } : x }))
    setEntries(xs => xs.map(x => { const m = entryMoves.find(k => k.id === x.id); return m ? { ...x, day, slot: m.slot } : x }))
    await api.moveSlots(itemMoves, entryMoves)
    const need = Math.max(slot, ...moves.map(m => m.slot)) + 1
    if (need > slotCount(day)) await api.setDaySlots(day, need)
  }

  const placeAt = async (d, day, slot, insert) => {
    const moves = makeRoom(day, slot, insert, d)
    moves.push({ ...d, slot })
    try { await applyMoves(day, moves, slot); reload() } catch (e) { fail(e) }
  }

  const moveItem = (id, fields) => moveItems([id], fields)
  const moveItems = async (ids, fields) => {
    setItems(xs => xs.map(x => (ids.includes(x.id) ? { ...x, ...fields } : x)))
    try { for (const id of ids) await api.boardItem(id, fields); reload() } catch (e) { fail(e) }
  }

  const onDrop = target => ev => {
    ev.preventDefault(); ev.stopPropagation()
    const d = drag.current
    drag.current = null
    if (!d) return
    if (target.allday) {
      if (d.kind !== 'entry') return toast('Jobs go in a slot; the all-day row is for stops and personal items')
      setEntries(xs => xs.map(x => (x.id === d.id ? { ...x, day: target.allday, slot: -1 } : x)))
      return api.boardEntry(d.id, { day: target.allday, slot: -1 }).then(reload, fail)
    }
    if (target.day) return placeAt(d, target.day, target.slot, target.insert)
    if (d.kind !== 'group') return
    if (target.delivered) {
      const done = stageByKey.done
      if (!done) return toast('There is no Delivered stage in Settings', 'error')
      const jobIds = new Set(rich.filter(x => d.ids.includes(x.id)).map(x => x.job.id))
      const rest = onBoard.filter(x => jobIds.has(x.job.id) && !d.ids.includes(x.id) && x.stage?.key !== 'done')
      if (rest.length) toast(`Marked delivered. The job stays on the calendar until its other ${rest.length} part${rest.length === 1 ? ' is' : 's are'} delivered too.`)
      return moveItems(d.ids, { stage_id: done.id })
    }
    if (target.pool) return moveItems(d.ids, { loc: 'pool', vendor_id: null, day: null, slot: null })
    if (target.vendor) return moveItems(d.ids, { loc: 'vendor', vendor_id: target.vendor, day: null, slot: null })
  }
  const allow = e => e.preventDefault()
  const startDrag = (kind, ref) => e => {
    setMenu(null)
    drag.current = kind === 'group' ? { kind, ids: ref.ids } : { kind, id: ref }
    try { e.dataTransfer.setData('text/plain', kind === 'group' ? ref.key : ref); e.dataTransfer.effectAllowed = 'move' } catch { /* some browsers */ }
  }

  /* ---------- stops and personal items: create, edit, delete ---------- */
  const openEditor = (ev, info) => { setMenu(null); setEditor({ ...info, rect: ev.currentTarget.getBoundingClientRect() }) }

  const createEntry = async (fields, day, slot, insert) => {
    if (fields.all_day) { const { all_day, ...rest } = fields; return api.boardEntry(null, { ...rest, day, slot: -1 }) } // eslint-disable-line no-unused-vars
    delete fields.all_day
    const moves = makeRoom(day, slot, insert)
    await applyMoves(day, moves, slot)
    await api.boardEntry(null, { ...fields, day, slot })
  }

  const saveEditor = async (fields, ed = editor, how) => {
    const { entry, occ } = ed
    try {
      if (!entry) {                                   // new
        setEditor(null)
        await createEntry(fields, fields.day, ed.slot, ed.insert)
        toast('Added')
        return reload()
      }
      if (entry.repeat && occ && !how) { setScope({ action: 'save', fields, ed }); return }
      setEditor(null); setScope(null)
      // All day: slot -1 (row above the slots). Leaving all day: first free slot that day.
      const wasAll = isAllDay(entry)
      if (fields.all_day && !wasAll) fields.slot = -1
      if (!fields.all_day && wasAll) {
        const used = new Set([...dayGroups(fields.day).map(x => x.slot), ...entries.filter(x => x.day === fields.day && !isAllDay(x)).map(x => x.slot)])
        let k = 0
        while (used.has(k)) k++
        fields.slot = k
      }
      const allDayFlag = fields.all_day
      delete fields.all_day
      const moved = fields.day !== (occ || entry.day)
      if (!entry.repeat || how === 'all' || (how === 'following' && occ === entry.day)) {
        const keep = how === 'all' && !moved ? { ...fields, day: entry.day } : fields
        await api.boardEntry(entry.id, keep)
      } else if (how === 'this') {
        await api.boardEntry(entry.id, { skip_dates: [...(entry.skip_dates || []), occ] })
        await createEntry({ ...fields, all_day: allDayFlag, repeat: '', repeat_end: null, skip_dates: [] }, fields.day, ed.slot ?? entry.slot)
      } else {                                         // this and following
        await api.boardEntry(entry.id, { repeat_end: addDays(occ, -1) })
        await createEntry({ ...fields, all_day: allDayFlag, skip_dates: [] }, fields.day, ed.slot ?? entry.slot)
      }
      toast('Saved')
      reload()
    } catch (e) { fail(e) }
  }

  const deleteEntry = async (ed = editor, how) => {
    const { entry, occ } = ed
    if (entry.repeat && occ && !how) { setScope({ action: 'delete', ed }); return }
    setEditor(null); setScope(null)
    try {
      setEntries(xs => (how === 'this' || how === 'following' ? xs : xs.filter(x => x.id !== entry.id)))
      if (!entry.repeat || how === 'all' || (how === 'following' && occ === entry.day)) await api.deleteBoardEntry(entry.id)
      else if (how === 'this') await api.boardEntry(entry.id, { skip_dates: [...(entry.skip_dates || []), occ] })
      else await api.boardEntry(entry.id, { repeat_end: addDays(occ, -1) })
      toast('Deleted')
      reload()
    } catch (e) { fail(e) }
  }

  const duplicateEntry = async () => {
    const { entry, occ } = editor
    setEditor(null)
    const day = occ || entry.day
    const used = new Set([...dayGroups(day).map(x => x.slot), ...entries.filter(e => e.day === day).map(e => e.slot)])
    let slot = 0
    while (used.has(slot)) slot++
    try {
      const { id, created_at, ...rest } = entry // eslint-disable-line no-unused-vars
      await createEntry({ ...rest, all_day: isAllDay(entry), repeat: '', repeat_end: null, skip_dates: [] }, day, slot)
      toast('Duplicated')
      reload()
    } catch (e) { fail(e) }
  }

  /* ---------- jobs (each card = the parts of one job in one place) ---------- */
  const setStage = (it, st) => moveItem(it.id, { stage_id: st.id })
  const setStageAll = (g, st) => moveItems(g.ids, { stage_id: st.id })
  const toggleIssue = async it => {
    try { await api.setLineIssue(it.line.id, !it.line.issue); reload(); toast(it.line.issue ? 'Issue cleared' : 'Marked as an issue') } catch (e) { fail(e) }
  }
  const toggleHot = async it => {
    try { await api.setLineHot(it.line.id, !it.line.hot); reload(); toast(it.line.hot ? 'No longer HOT' : 'Marked HOT everywhere') } catch (e) { fail(e) }
  }
  const clearGroups = list => {
    const ids = list.flatMap(g => g.ids)
    setConfirm({
      title: list.length === 1 ? `Remove “${jobLabel(list[0], data)}” from the calendar?` : `Remove all ${list.length} delivered jobs from the calendar?`,
      text: 'This only takes it off the calendar. The job, the parts, prices, photos and history are not changed.',
      yes: 'Remove', danger: true,
      onYes: async () => {
        setConfirm(null)
        setItems(xs => xs.map(x => (ids.includes(x.id) ? { ...x, loc: 'cleared' } : x)))
        try { for (const id of ids) await api.boardItem(id, { loc: 'cleared' }); reload() } catch (e) { fail(e) }
      },
    })
  }
  const notDelivered = g => moveItems(g.ids, { stage_id: (stageByKey.ready || stageByKey.atv || stages.find(s => s.key !== 'new' && s.key !== 'done') || newStage).id })
  const poNum = l => (l.vendor_po_id ? data.pos.find(p => p.id === l.vendor_po_id)?.po_number : null)
  const groupPo = g => { const ps = [...new Set(g.items.map(i => poNum(i.line)).filter(Boolean))]; return ps.length === 1 ? ps[0] : ps.length ? `${ps.length} POs` : null }

  const JobCard = ({ g, compact, inVendor }) => {
    const L = groupLook(g)
    const hot = g.items.some(i => i.line.hot)
    const issue = g.items.some(i => i.line.issue)
    const po = groupPo(g)
    return (
      <button className={'gcard' + (L.mixed ? ' mixed' : '') + (menu?.key === g.key ? ' on' : '')} draggable onDragStart={startDrag('group', g)}
        onClick={e => { setEditor(null); setMenu(menu?.key === g.key ? null : { key: g.key, ids: g.ids, rect: e.currentTarget.getBoundingClientRect() }) }}
        style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}
        title={jobLabel(g, data, { withPo: true, withVendor: true }) + ' · ' + L.name}>
        <span className="gtext">{jobLabel(g, data, { compact, withVendor: !inVendor })}</span>
        {po && <span className="bpo">PO {po}</span>}
        {issue && <IssueTag />}
        {hot && <HotTag />}
        {L.mixed && <span className="gbars" aria-hidden="true">{L.bars.map((c, i) => <i key={i} style={{ background: c }} />)}</span>}
      </button>
    )
  }
  // The open pop-up follows its parts even after they move or change
  const menuGroup = menu && (() => {
    const its = rich.filter(x => menu.ids.includes(x.id))
    return its.length ? groupByJob(its)[0] : null
  })()
  // The all-day row is the same height on every day so the slots line up across the week
  const allDayH = Math.max(1, ...days.map(d => allDayOn(d).length)) * 22 + 4

  // Vendor columns: starred vendors, plus any other vendor while it has work there.
  // Split into a column on each side of the week.
  const calVendors = vendors.filter(v => v.starred || inVendor(v.id).length)
  const half = Math.ceil(calVendors.length / 2)
  const leftVendors = calVendors.slice(0, half)
  const rightVendors = calVendors.slice(half)
  const vendorBox = v => {
    const list = groupByJob(inVendor(v.id))
    return (
      <section key={v.id} className="gvendor" onDragOver={allow} onDrop={onDrop({ vendor: v.id })}>
        <div className="gvendorhead"><b title={v.name}>{vendorShort(v)}</b><em>{list.length || ''}</em></div>
        {list.map(g => <JobCard key={g.key} g={g} inVendor />)}
        {!list.length && <span className="gdrop">Drop jobs here</span>}
      </section>
    )
  }

  const legend = [...stages.map(s => ({ ...stageLook(s), name: s.name })), { ...STOP, style: 'solid', name: 'Driver stop' }, { ...PERSONAL, style: 'solid', name: 'Personal' }, { ...MAINT, style: 'solid', name: 'Maintenance' }]

  return (
    <div className="gcal">
      <div className="ghead">
        <h1>Calendar</h1>
        <span className="gsum" title="All open jobs, customer pricing"><b>{openJobs.length}</b> open {openJobs.length === 1 ? 'job' : 'jobs'} · <b>{money0(openTotal)}</b></span>
        <SharedNotes who="Office" />
        <div className="gnav">
          <button className="btn secondary small" onClick={() => setFocus(today())}>Today</button>
          <button className="gicon" aria-label="Previous week" onClick={() => setFocus(addDays(focus, -7))}>‹</button>
          <button className="gicon" aria-label="Next week" onClick={() => setFocus(addDays(focus, 7))}>›</button>
          <DatePickerButton label={monthTitle(days)} value={focus} week marks={marks} onPick={setFocus} />
        </div>
        <div className="spacer" />
        <LiveDot />
        <a className="btn secondary small" href="/driver" target="_blank" rel="noreferrer">Driver view ↗</a>
        <button className="btn secondary small" onClick={toggleSide} aria-pressed={side}>{side ? 'Hide vendors' : 'Show vendors'}</button>
        <HelpButton title="Calendar help">
          <p>• The calendar shows <b>jobs</b>. New jobs land in <b>Unassigned</b>. Drag a job to a vendor or a day; all its parts go with it.</p>
          <p>• Click a job to set the status of <b>each part</b>, or use <b>Set all parts to</b>. The job’s color is the status of its part that is <b>furthest behind</b> (in the order set in Settings), so it only changes once every part has moved on. Issue is first in that order, so one part with an issue shows the whole job as Issue.</p>
          <p>• A job gets <b>one card per vendor</b>: if its parts go to Tronic and QMF, it shows as two cards (“→ Tronic”, “→ QMF”), each holding only that vendor’s parts. Set the vendor on each part in the job.</p>
          <p>• To send one part somewhere else, click the card and use the box under that part (Unassigned or a vendor). The job then shows in both places, each card holding only the parts that are there.</p>
          <p>• Drag anything anywhere. Dropping on a filled slot, or on the thin line between two, slides the others down. Empty slots stay as spacing.</p>
          <p>• Click an empty slot (or the + between two) to add a <b>vendor stop</b>, a <b>custom</b> item or a <b>personal</b> item. Pick a color, a repeat, and notes. Click any stop or personal item to edit, recolor, duplicate or delete it.</p>
          <p>• Tick <b>All day</b> (or click the small + under the date) to put a stop or personal item at the top of the day, above the slots. Drag items in or out of that row.</p>
          <p>• <b>Issue</b> works like HOT: click a job and use <b>Mark issue</b> on a part. The job card shows a red ISSUE tag until it’s cleared. The driver and the job page see it too.</p>
          <p>• Only vendors ticked <b>On calendar</b> get a column (tick them on the Vendors page). Any other vendor shows up while it has work there.</p>
          <p>• Drag a job onto <b>Delivered</b> to mark its parts delivered. A job only moves to <b>Delivered</b> once <b>every</b> part of the job is delivered (even when it’s split into cards for different vendors); then it shows there as one card.</p>
          <p>• The driver sees stops and jobs in slot order, in your colors. He never sees Unassigned, personal items or maintenance reminders.</p>
          <p>• Grey wrench items are maintenance reminders from the Maintenance page.</p>
          <p>• The ☰ button at the top left hides the menu for more room; “Hide vendors” gives the days the full width.</p>
          <p>• <b>Notes</b> opens a notepad shared with the driver. Either of you can write in it; a dot means the driver changed it.</p>
          <p>• The green <b>Live</b> dot means changes made by the driver or anyone else show up here right away, no refresh needed.</p>
          <p>• Nothing here changes a job, part, price, PO or invoice. Only HOT is shared.</p>
        </HelpButton>
      </div>

      <section className={'gpool' + (pool.length ? '' : ' empty')} onDragOver={allow} onDrop={onDrop({ pool: true })}>
        <b>Unassigned</b>
        {groupByJob(pool).map(g => <div key={g.key} className="gpoolitem"><JobCard g={g} /></div>)}
        {!pool.length && <span className="muted small">nothing waiting</span>}
        <div className="glegend">{legend.map(l => <span key={l.name}><i style={{ background: l.bg, borderColor: l.border, borderStyle: l.style }} />{l.name}</span>)}<span><i className="hoti" />HOT</span><span><i className="issuei" />Issue</span></div>
      </section>

      <div className={'gbody' + (side ? '' : ' noside')}>
        {side && <aside className="gside">{leftVendors.map(vendorBox)}</aside>}
        <section className="gweek">
          {days.map(day => {
            const n = slotCount(day)
            const grid = Array.from({ length: n }, () => null)
            // Two things saved in the same slot (e.g. a part switched to another vendor kept its spot):
            // show the second one in the next free slot instead of hiding it
            const put = (x, want) => {
              let i = Math.max(0, want ?? 0)
              while (i < grid.length && grid[i]) i++
              while (grid.length <= i) grid.push(null)
              grid[i] = x
            }
            ;[...dayGroups(day).filter(g => g.slot != null).map(g => ({ x: { kind: 'group', g }, s: g.slot })),
              ...baseEntries(day).map(e => ({ x: { kind: 'entry', e }, s: e.slot }))]
              .sort((a, b) => a.s - b.s)
              .forEach(({ x, s }) => put(x, s))
            const extras = [
              ...entries.filter(e => e.day !== day && e.repeat && !isAllDay(e) && occursOn(e, day)).map(e => ({ kind: 'entry', e, repeatOf: true, want: e.slot })),
              ...maintOn(day).map(m => ({ kind: 'maint', m, want: 0 })),
            ]
            extras.forEach(x => {
              let i = Math.min(x.want ?? 0, grid.length)
              while (i < grid.length && grid[i]) i++
              if (i >= grid.length) grid.push(null)
              grid[i] = x
            })
            const d = parse(day)
            return (
              <div key={day} className={'gday' + (isWeekend(day) ? ' wkend' : '') + (day === todayIso ? ' today' : '')}>
                <div className="gdayhead">
                  <span className="gdow">{dow(day)}</span>
                  <span className="gdate">{d.getDate()}</span>
                </div>
                <div className="gallday" style={{ minHeight: allDayH }} onDragOver={allow} onDrop={onDrop({ allday: day })}>
                  {allDayOn(day).map(e => {
                    const C = entryLook(e)
                    const v = vendorById[e.vendor_id]
                    return (
                      <button key={e.id} className={'gentry' + (editor?.entry?.id === e.id && editor?.occ === day ? ' on' : '')} draggable={e.day === day} onDragStart={startDrag('entry', e.id)}
                        onClick={ev => openEditor(ev, { entry: e, occ: day, slot: -1 })}
                        style={{ background: C.bg, color: C.fg, borderColor: C.border }}
                        title={'All day · ' + (e.kind === 'personal' ? 'Personal (office only)' : 'Driver stop') + (e.notes ? `\n${e.notes}` : '')}>
                        <span className="gtext">{e.label || (v ? vendorShort(v) : 'Stop')}</span>
                        {e.repeat && <span className="grep" aria-label="Repeats">↻</span>}
                      </button>
                    )
                  })}
                  <button className="galladd" onClick={ev => openEditor(ev, { day, slot: -1, allDay: true })} aria-label={`Add an all-day item on ${longDay(day)}`}>+</button>
                </div>
                <div className="gslots">
                  {grid.map((cell, i) => (
                    <div key={i} className="gslotwrap">
                      {i > 0 && (
                        <div className="bgap" onDragOver={allow} onDrop={onDrop({ day, slot: i, insert: true })}>
                          <button className="bgapbtn" aria-label="Add between" onClick={e => openEditor(e, { day, slot: i, insert: true })}>+</button>
                        </div>
                      )}
                      <div className="gslot" onDragOver={allow} onDrop={onDrop({ day, slot: i })}>
                        {!cell && <button className="gempty" onClick={e => openEditor(e, { day, slot: i })} aria-label={`Add to ${longDay(day)}, slot ${i + 1}`}>{isWeekend(day) ? '' : i + 1}</button>}
                        {cell?.kind === 'group' && <JobCard g={cell.g} compact />}
                        {cell?.kind === 'entry' && (() => {
                          const e = cell.e
                          const C = entryLook(e)
                          const v = vendorById[e.vendor_id]
                          return (
                            <button className={'gentry' + (editor?.entry?.id === e.id && editor?.occ === day ? ' on' : '')} draggable={!cell.repeatOf} onDragStart={startDrag('entry', e.id)}
                              onClick={ev => openEditor(ev, { entry: e, occ: day, slot: e.day === day ? e.slot : i })}
                              style={{ background: C.bg, color: C.fg, borderColor: C.border }}
                              title={(e.kind === 'personal' ? 'Personal (office only)' : 'Driver stop') + (e.repeat ? ` · repeats ${repeatLabel(e.repeat, e).toLowerCase()}` : '') + (e.notes ? `\n${e.notes}` : '')}>
                              <span className="gtext">{e.label || (v ? vendorShort(v) : 'Stop')}</span>
                              {e.repeat && <span className="grep" aria-label="Repeats">↻</span>}
                            </button>
                          )
                        })()}
                        {cell?.kind === 'maint' && (
                          <button className="gentry" onClick={() => openPanel({ type: 'maintenance-form', id: cell.m.id })}
                            style={{ background: MAINT.bg, color: MAINT.fg, borderColor: MAINT.border }} title="Maintenance reminder (office only)">
                            <span className="gwrench"><Icon name="maintenance" size={12} /></span><span className="gtext">{cell.m.item}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  <button className="bmore" onClick={async () => { try { await api.setDaySlots(day, n + 3); reload() } catch (e) { fail(e) } }} title="Add 3 more slots to this day">+ more</button>
                </div>
              </div>
            )
          })}
        </section>

        {side && (
          <aside className="gside">
            {rightVendors.map(vendorBox)}
            <section className="gvendor gdone" onDragOver={allow} onDrop={onDrop({ delivered: true })} title="Drop a job here to mark all its parts Delivered">
              <div className="gvendorhead"><b>Delivered</b><em>{deliveredGroups.length || ''}</em>{deliveredGroups.length > 0 && <button className="btn ghost small" onClick={() => clearGroups(deliveredGroups)}>Clear all</button>}</div>
              {deliveredGroups.map(g => (
                <div key={g.key} className="bdone">
                  <span title={jobLabel(g, data, { withPo: true })}>✓ {jobLabel(g, data)}</span>
                  <button className="btn ghost small" onClick={() => notDelivered(g)} title="Not delivered">Undo</button>
                  <button className="btn ghost small" onClick={() => clearGroups([g])}>Clear</button>
                </div>
              ))}
              {!deliveredGroups.length && <span className="gdrop">Drop jobs here when delivered</span>}
            </section>
          </aside>
        )}
      </div>

      {menuGroup && (
        <Popover rect={menu.rect} onClose={() => setMenu(null)} width={420}>
          <JobPopup g={menuGroup} data={data} poNum={poNum} customer={customerById[menuGroup.job.customer_id]}
            onStage={setStage} onStageAll={s => setStageAll(menuGroup, s)} onHot={toggleHot} onIssue={toggleIssue}
            onEditLine={it => { setMenu(null); openPanel({ type: 'edit-line', lineId: it.line.id }) }}
            onJob={() => { setMenu(null); showJob(menuGroup.job.id) }}
            onSend={(it, where) => { setMenu(m => { const ids = m.ids.filter(x => x !== it.id); return ids.length ? { ...m, ids } : null }); return moveItem(it.id, where === 'pool' ? { loc: 'pool', vendor_id: null, day: null, slot: null } : { loc: 'vendor', vendor_id: where, day: null, slot: null }) }}
            onPool={menuGroup.items[0].loc !== 'pool' ? () => { setMenu(null); moveItems(menuGroup.ids, { loc: 'pool', vendor_id: null, day: null, slot: null }) } : null} />
        </Popover>
      )}
      {editor && (
        <Popover rect={editor.rect} onClose={() => setEditor(null)} width={400}>
          <EntryEditor ed={editor} vendors={vendors} onSave={f => saveEditor(f)} onDelete={() => deleteEntry()} onDuplicate={duplicateEntry} onClose={() => setEditor(null)} />
        </Popover>
      )}
      {scope && (
        <div className="overlay center" style={{ zIndex: 96 }} onMouseDown={e => { if (e.target === e.currentTarget) setScope(null) }}>
          <div className="modal" role="dialog" aria-label="Repeating item" style={{ width: 340 }}>
            <h3>{scope.action === 'delete' ? 'Delete repeating item' : 'Edit repeating item'}</h3>
            <ScopeChoice onCancel={() => setScope(null)} onOk={how => (scope.action === 'delete' ? deleteEntry(scope.ed, how) : saveEditor(scope.fields, scope.ed, how))} />
          </div>
        </div>
      )}
      {confirm && <Confirm {...confirm} onNo={() => setConfirm(null)} />}
    </div>
  )
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function monthTitle(days) {
  const a = parse(days[0]), b = parse(days[6])
  if (a.getMonth() === b.getMonth()) return `${MONTHS[a.getMonth()]} ${a.getFullYear()}`
  const short = m => MONTHS[m].slice(0, 3)
  return a.getFullYear() === b.getFullYear() ? `${short(a.getMonth())} – ${short(b.getMonth())} ${b.getFullYear()}` : `${short(a.getMonth())} ${a.getFullYear()} – ${short(b.getMonth())} ${b.getFullYear()}`
}

/* A floating card next to what was clicked, like Google Calendar's pop-ups */
function Popover({ rect, onClose, width, children }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: -9999, top: 0 })
  // Keep the whole pop-up on screen, also when it grows (history loads, History opened)
  useLayoutEffect(() => {
    const place = () => {
      const h = ref.current?.offsetHeight || 300
      const vw = window.innerWidth, vh = window.innerHeight
      let left = rect.right + 8
      if (left + width > vw - 8) left = rect.left - width - 8
      if (left < 8) left = Math.max(8, Math.min(vw - width - 8, rect.left))
      let top = Math.min(rect.top, vh - h - 8)
      if (top < 8) top = 8
      setPos(p => (p.left === left && p.top === top ? p : { left, top }))
    }
    place()
    const ro = typeof ResizeObserver !== 'undefined' && ref.current ? new ResizeObserver(place) : null
    ro?.observe(ref.current)
    window.addEventListener('resize', place)
    return () => { ro?.disconnect(); window.removeEventListener('resize', place) }
  }, [rect, width])
  useEffect(() => {
    const down = e => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest?.('.overlay')) onClose() }
    const key = e => { if (e.key === 'Escape') onClose() }
    const t = setTimeout(() => document.addEventListener('mousedown', down), 0)
    document.addEventListener('keydown', key)
    return () => { clearTimeout(t); document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [onClose])
  return <div ref={ref} className="gpop" style={{ width, left: pos.left, top: pos.top }} role="dialog">{children}</div>
}

/* Job pop-up: set each part's status (or all at once); the job's color follows its parts */
function JobPopup({ g, data, poNum, customer, onStage, onStageAll, onHot, onIssue, onEditLine, onJob, onSend, onPool }) {
  const { stages, vendors } = data
  const L = groupLook(g)
  const dues = g.items.map(i => custDueOf(i.line, g.job)).filter(Boolean).sort()
  return (
    <div className="gpartpop">
      <div className="gpophead">
        <b>Job {g.job.job_number}</b>
        <span className="gjobstatus" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }} title={L.differs ? 'The job shows the status of the part that is furthest behind' : ''}>{L.name}</span>
      </div>
      <div className="gfacts">
        <div><span>Customer</span>{customer?.name || '—'}</div>
        <div><span>Customer PO</span>{g.job.customer_po || '—'}</div>
        <div><span>Due</span>{dues[0] ? `Customer ${md(dues[0])}` : 'Customer —'}</div>
      </div>
      <div className="gjobparts">
        {g.items.map(it => {
          const part = data.partById[it.line.part_id]
          const vd = vendDueOf(it.line)
          const v = data.vendorById[it.line.vendor_id]
          const where = it.loc === 'vendor' ? it.vendor_id : it.loc === 'pool' ? 'pool' : ''
          const S0 = stageLook(it.stage)
          const stripe = S0.bg.toLowerCase() === '#ffffff' || S0.bg.toLowerCase() === '#fff' ? S0.border : S0.bg
          return (
            <div key={it.id} className="gjobpart" style={{ borderColor: stripe, borderLeftColor: stripe }}>
              <div className="gjobparthead">
                <b>{partNo(part) || '—'}</b>
                <span className="gpartstatus" style={{ background: S0.bg, color: S0.fg, borderColor: S0.border, borderStyle: S0.style }}>{it.stage?.name}</span>
                <span className="muted small">{it.line.quantity?.toLocaleString()} pcs{v ? ` · ${vendorShort(v)}` : ''}{poNum(it.line) ? ` · PO ${poNum(it.line)}` : ''}{vd ? ` · vendor due ${md(vd)}` : ''}</span>
                {it.line.issue && <IssueTag />}
                {it.line.hot && <HotTag />}
              </div>
              <div className="gstages small">
                {stages.map(s => {
                  const S = stageLook(s)
                  const on = s.id === it.stage?.id
                  return <button key={s.id} className={'bstage' + (on ? ' cur' : '')} disabled={on} style={{ background: S.bg, color: S.fg, borderColor: S.border, borderStyle: S.style }} onClick={() => onStage(it, s)}>{on ? '✓ ' : ''}{s.name}</button>
                })}
              </div>
              <div className="gjobpartacts">
                {g.items.length > 1 && (
                  <select value={where} onChange={e => onSend(it, e.target.value)} aria-label={`Move ${partNo(part)} by itself`} title="Move just this part">
                    {where === '' && <option value="">On this day</option>}
                    <option value="pool">Unassigned</option>
                    <VendorOptions vendors={vendors} short />
                  </select>
                )}
                <button className={'btn small issuebtn2' + (it.line.issue ? ' on' : '')} onClick={() => onIssue(it)}>{it.line.issue ? 'Clear issue' : 'Mark issue'}</button>
                <button className={'btn small hotbtn2' + (it.line.hot ? ' on' : '')} onClick={() => onHot(it)}>{it.line.hot ? 'Remove HOT' : 'Mark HOT'}</button>
                <button className="btn ghost small" onClick={() => onEditLine(it)}>Edit line</button>
              </div>
            </div>
          )
        })}
      </div>
      {g.items.length > 1 && (
        <div className="gsetall">
          <span>Set all parts to</span>
          <div className="gstages small">
            {stages.map(s => {
              const S = stageLook(s)
              return <button key={s.id} className="bstage" style={{ background: S.bg, color: S.fg, borderColor: S.border, borderStyle: S.style }} onClick={() => onStageAll(s)}>{s.name}</button>
            })}
          </div>
        </div>
      )}
      <CardHistory jobId={g.job.id} refresh={g.items.map(i => `${i.stage?.id}${i.loc}${i.day}${i.vendor_id}${i.line.hot}${i.line.issue}`).join('|')} />
      <div className="gpopacts">
        <button className="btn secondary small" onClick={onJob}>Open job</button>
        {onPool && <button className="btn ghost small" onClick={onPool}>Back to Unassigned</button>}
      </div>
    </div>
  )
}

const TYPES = [['vendor', 'Vendor stop'], ['custom', 'Custom'], ['personal', 'Personal']]

function EntryEditor({ ed, vendors, onSave, onDelete, onDuplicate, onClose }) {
  const e = ed.entry
  const startDay = e ? ed.occ || e.day : ed.day
  const [type, setType] = useState(e ? (e.kind === 'personal' ? 'personal' : e.vendor_id ? 'vendor' : 'custom') : 'vendor')
  const [label, setLabel] = useState(e?.label || '')
  const [vendorId, setVendorId] = useState(e?.vendor_id || '')
  const [day, setDay] = useState(startDay)
  const [repeat, setRepeat] = useState(e?.repeat || '')
  const [every, setEvery] = useState(e?.repeat_interval || 1)
  const [unit, setUnit] = useState(e?.repeat_unit || 'week')
  const [ends, setEnds] = useState(e?.repeat_end || '')
  const [color, setColor] = useState(e?.color || '')
  const [allDay, setAllDay] = useState(e ? (e.slot ?? 0) < 0 : !!ed.allDay)
  const [notes, setNotes] = useState(e?.notes || '')
  const [err, setErr] = useState('')
  const titleRef = useRef(null)
  useEffect(() => { if (!e) titleRef.current?.focus() }, [e])

  const vendor = vendors.find(v => v.id === vendorId)
  const defColor = type === 'personal' ? PERSONAL : STOP
  const save = () => {
    const title = label.trim() || (type === 'vendor' && vendor ? vendor.name : '')
    if (type === 'vendor' && !vendorId) return setErr('Pick a vendor')
    if (!title) return setErr('Add a title')
    onSave({
      kind: type === 'personal' ? 'personal' : 'stop',
      vendor_id: type === 'vendor' ? vendorId : null,
      label: title, day, repeat,
      repeat_interval: repeat === 'custom' ? Math.max(1, parseInt(every) || 1) : 1,
      repeat_unit: repeat === 'custom' ? unit : null,
      repeat_end: repeat ? ends || null : null,
      color: color || null, notes: notes.trim() || null,
      all_day: allDay,
    })
  }
  return (
    <div className="gedit" onKeyDown={ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') save() }}>
      <div className="gedittop">
        {e && <button className="gicon" title="Duplicate" aria-label="Duplicate" onClick={onDuplicate}><Icon name="copy" size={17} /></button>}
        {e && <button className="gicon" title="Delete" aria-label="Delete" onClick={onDelete}><Icon name="trash" size={17} /></button>}
        <button className="gicon" title="Close" aria-label="Close" onClick={onClose}><Icon name="x" size={17} /></button>
      </div>
      <input ref={titleRef} className="gtitle" placeholder={type === 'vendor' ? 'Add title (optional)' : 'Add title'} value={label} onChange={ev => { setLabel(ev.target.value); setErr('') }} aria-label="Title" />
      <div className="gtypes" role="tablist">
        {TYPES.map(([k, l]) => <button key={k} role="tab" aria-selected={type === k} className={type === k ? 'on' : ''} onClick={() => { setType(k); setErr('') }}>{l}</button>)}
      </div>
      {type === 'vendor' && (
        <div className="grow"><span className="gi"><Icon name="vendors" size={17} /></span>
          <select value={vendorId} onChange={ev => { setVendorId(ev.target.value); setErr('') }} aria-label="Vendor">
            <option value="">Pick a vendor…</option>
            <VendorOptions vendors={vendors} />
          </select>
        </div>
      )}
      {type === 'personal' && <div className="gnote">Office only. The driver never sees it.</div>}
      <div className="grow"><span className="gi"><Icon name="calendar" size={17} /></span>
        <input type="date" value={day} onChange={ev => ev.target.value && setDay(ev.target.value)} aria-label="Day" />
        <span className="muted small">{longDay(day)}</span>
        <label className="gallcheck"><input type="checkbox" checked={allDay} onChange={ev => setAllDay(ev.target.checked)} /> All day</label>
      </div>
      <div className="grow"><span className="gi"><Icon name="repeat" size={17} /></span>
        <select value={repeat} onChange={ev => setRepeat(ev.target.value)} aria-label="Repeat">
          {repeatOptions(day).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {repeat === 'custom' && (
        <div className="grow sub">Every
          <input type="number" min="1" value={every} onChange={ev => setEvery(ev.target.value)} style={{ width: 60 }} aria-label="Every" />
          <select value={unit} onChange={ev => setUnit(ev.target.value)} aria-label="Unit">
            {['day', 'week', 'month', 'year'].map(u => <option key={u} value={u}>{u}{parseInt(every) > 1 ? 's' : ''}</option>)}
          </select>
        </div>
      )}
      {repeat && (
        <div className="grow sub">Ends
          <select value={ends ? 'on' : 'never'} onChange={ev => setEnds(ev.target.value === 'on' ? addDays(day, 28) : '')} aria-label="Ends">
            <option value="never">Never</option><option value="on">On date</option>
          </select>
          {ends && <input type="date" value={ends} min={day} onChange={ev => setEnds(ev.target.value)} aria-label="End date" />}
        </div>
      )}
      <div className="grow"><span className="gi"><Icon name="palette" size={17} /></span>
        <div className="gswatches">
          <button className={'gsw' + (!color ? ' on' : '')} title={type === 'personal' ? 'Default orange' : 'Default light blue'} style={{ background: defColor.bg, borderColor: defColor.border }} onClick={() => setColor('')} aria-label="Default color" />
          {GCOLORS.map(([c, n]) => <button key={c} className={'gsw' + (color === c ? ' on' : '')} title={n} aria-label={n} style={{ background: c, borderColor: c }} onClick={() => setColor(c)} />)}
        </div>
      </div>
      <div className="grow top"><span className="gi"><Icon name="notes" size={17} /></span>
        <textarea rows="2" placeholder="Add description" value={notes} onChange={ev => setNotes(ev.target.value)} aria-label="Description" />
      </div>
      {err && <div className="gerr">{err}</div>}
      {e && <CardHistory entryId={e.id} showParts={false} refresh={`${e.day}${e.label}${e.notes}`} />}
      <div className="geditfoot">
        <span className="muted small">{allDay ? 'Top of the day, above the slots' : e ? '' : ed.insert ? 'Goes between two slots' : `Slot ${(ed.slot < 0 ? 0 : ed.slot) + 1}`}</span>
        <div className="spacer" />
        <button className="btn secondary small" onClick={onClose}>Cancel</button>
        <button className="btn primary small" onClick={save}>Save</button>
      </div>
    </div>
  )
}

function ScopeChoice({ onOk, onCancel }) {
  const [how, setHow] = useState('this')
  return (
    <>
      {[['this', 'This one'], ['following', 'This and following'], ['all', 'All of them']].map(([k, l]) => (
        <label key={k} className="gradio"><input type="radio" name="scope" checked={how === k} onChange={() => setHow(k)} /> {l}</label>
      ))}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn secondary" onClick={onCancel}>Cancel</button>
        <button className="btn primary" onClick={() => onOk(how)}>OK</button>
      </div>
    </>
  )
}
