import { useEffect, useMemo, useState } from 'react'
import { api, useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, today, weekDays, weekStart } from '../lib/dates'
import { custDueOf, entryLook, GCOLORS, groupByJob, groupLook, jobLabel, stageLook, vendDueOf, vendorShort } from '../lib/board'
import { custAmt, vendAmt } from '../lib/calc'
import { dateFmt, matches, money, unit } from '../lib/format'
import { partNo } from '../lib/partno'
import { HelpButton, HotTag, Icon, IssueTag, Thumb, addressLines } from './ui'
import { MobilePage, Sheet, Tab } from './Mobile'
import SharedNotes, { LiveDot } from './SharedNotes'
import { AccountButton } from './Login'
import { emailsOf } from './PeoplePanels'
import DatePickerButton from './DatePicker'

/*
  Office on the phone (/m). Same data as the desktop app, laid out for a phone.
  Today: the day's schedule, Unassigned and what's at each vendor; tap a job to set each part's
  status, HOT or Issue, or edit the line. Jobs: search and open jobs. Look up: parts, customers,
  vendors. More: notes, photos, desktop site.
*/
export default function OfficeMobile() {
  const data = useData()
  // Screens and panels are kept in the browser history, so the phone's Back button steps back
  // through the app (panel → job → list → previous tab) instead of leaving it.
  const START = { tab: 'today', job: null, look: null, card: null, line: null }
  const [nav, setNav] = useState(() => (window.history.state?.m ? { ...START, ...window.history.state.m } : START))
  useEffect(() => {
    if (!window.history.state?.m) window.history.replaceState({ m: nav }, '')
    const on = e => setNav(e.state?.m ? { ...START, ...e.state.m } : START)
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const push = patch => { const next = { ...nav, ...patch }; window.history.pushState({ m: next }, ''); setNav(next) }
  const back = () => window.history.back()
  const { tab, job: jobOpen, look, card: cardOpen, line: lineOpen } = nav
  const [photo, setPhoto] = useState(null)

  if (!data.loaded) return <div className="mob"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="mob"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const go = t => { if (t === tab && !jobOpen && !look) return; push({ tab: t, job: null, look: null, card: null, line: null }); window.scrollTo(0, 0) }
  const setJobOpen = id => { push({ job: id, card: null, line: null }); window.scrollTo(0, 0) }
  const setLook = l => { push({ look: l }); window.scrollTo(0, 0) }
  const setCardOpen = ids => push({ card: ids })
  const setLineOpen = id => push({ line: id })
  const titles = { today: 'Today', jobs: jobOpen ? `Job ${data.jobById[jobOpen]?.job_number || ''}` : 'Jobs', look: look ? lookTitle(look, data) : 'Look up', more: 'More' }
  const canBack = (tab === 'jobs' && jobOpen) || (tab === 'look' && look)

  return (
    <MobilePage
      eyebrow="LIF Office"
      title={titles[tab]}
      left={canBack ? <button className="mback" onClick={back} aria-label="Back"><Icon name="back" size={20} />Back</button> : <LiveDot />}
      right={<>
        <AccountButton here="mobile" compact />
        <HelpButton round title="Phone version help">
          <p>• This is the office app laid out for a phone. Everything you change here shows up on the computer right away, and the other way around.</p>
          <p>• <b>Today</b>: pick a day to see its stops and jobs in order. Below are <b>Unassigned</b> jobs and what’s at each vendor. Tap a job to set each part’s status, mark HOT or Issue, edit the line, or move it to a vendor, Unassigned or a day. Tap <b>Add</b> to put a stop, custom or personal item on the day.</p>
          <p>• <b>Jobs</b>: search by job #, PO, customer or part. Tap a job to see its parts and totals; tap a part line to edit it.</p>
          <p>• <b>Look up</b>: parts, customers and vendors. Tap a phone number to call or an address to open maps.</p>
          <p>• <b>More</b>: the shared notes with the driver, adding photos, and the full desktop site.</p>
        </HelpButton>
      </>}
      tabs={<>
        <Tab icon="calendar" label="Today" on={tab === 'today'} onClick={() => go('today')} />
        <Tab icon="jobs" label="Jobs" on={tab === 'jobs'} onClick={() => go('jobs')} />
        <Tab icon="look" label="Look up" on={tab === 'look'} onClick={() => go('look')} />
        <Tab icon="more" label="More" on={tab === 'more'} onClick={() => go('more')} />
      </>}
    >
      {tab === 'today' && <TodayTab onCard={setCardOpen} />}
      {tab === 'jobs' && (jobOpen ? <JobDetail id={jobOpen} onLine={setLineOpen} onPhoto={setPhoto} /> : <JobsList onOpen={setJobOpen} />)}
      {tab === 'look' && <LookUp look={look} setLook={setLook} onPhoto={setPhoto} onJob={id => { push({ tab: 'jobs', look: null, job: id }); window.scrollTo(0, 0) }} />}
      {tab === 'more' && <MoreTab />}

      {cardOpen && !lineOpen && <CardSheet ids={cardOpen} onClose={back} onLine={setLineOpen} onJob={id => { const next = { tab: 'jobs', job: id, look: null, card: null, line: null }; window.history.replaceState({ m: next }, ''); setNav(next); window.scrollTo(0, 0) }} />}
      {lineOpen && <LineSheet id={lineOpen} onClose={back} />}
      {photo && (
        <div className="lightbox" onClick={() => setPhoto(null)}>
          <img src={photo.storage_path} alt="Part" />
          <button aria-label="Close">×</button>
        </div>
      )}
    </MobilePage>
  )
}

function lookTitle(look, data) {
  if (look.kind === 'part') return partNo(data.partById[look.id]) || 'Part'
  if (look.kind === 'customer') return data.customerById[look.id]?.name || 'Customer'
  return data.vendorById[look.id]?.name || 'Vendor'
}

const stripeOf = L => (L.bg.toLowerCase() === '#ffffff' || L.bg.toLowerCase() === '#fff' ? L.border : L.bg)

/* Board items with their line, job and stage (same as the office calendar) */
function useRich() {
  const data = useData()
  return useMemo(() => {
    const { stageById, stageByKey, lineById, jobById } = data
    return data.bitems.map(it => {
      const line = lineById[it.job_part_id]
      const job = line && jobById[line.job_id]
      return { ...it, line, job, stage: stageById[it.stage_id] || stageByKey.new }
    }).filter(x => x.line && x.job && x.loc !== 'cleared')
  }, [data])
}

/* ---------------- Today ---------------- */
function TodayTab({ onCard }) {
  const data = useData()
  const rich = useRich()
  const [day, setDay] = useState(today())
  const [adding, setAdding] = useState(false)
  const [entryOpen, setEntryOpen] = useState(null)

  // Jobs leave the board only when every part of the job is delivered (same rule as the desktop)
  const allDone = new Map()
  rich.forEach(x => allDone.set(x.job.id, (allDone.get(x.job.id) ?? true) && x.stage?.key === 'done'))
  const active = rich.filter(x => !allDone.get(x.job.id))
  const pool = active.filter(x => x.loc === 'pool' || (x.loc === 'vendor' && !x.vendor_id) || (x.loc === 'day' && !x.day))

  const thisWeek = weekStart(today())
  const weekOf = weekStart(day)
  const days = weekDays(weekOf)
  const scheduleFor = d => [
    ...groupByJob(active.filter(x => x.loc === 'day' && x.day === d)).map(g => ({ slot: g.slot ?? 0, kind: 'job', g })),
    ...data.bentries.filter(e => occursOn(e, d)).map(e => ({ slot: e.slot ?? 0, kind: 'entry', e })),
    ...data.maint.filter(m => m.next_due === d && !m.next_done).map(m => ({ slot: 999, kind: 'maint', m })),
  ].sort((a, b) => a.slot - b.slot)
  const sched = scheduleFor(day)
  const marks = new Set([...active.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...data.bentries.filter(e => !e.repeat).map(e => e.day)])

  return (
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

      <div className="msection">{longDay(day)}{day === today() ? ' · Today' : ''}<button className="maddbtn" onClick={() => setAdding(true)} aria-label="Add a stop or item"><Icon name="plus" size={16} /> Add</button></div>
      {sched.map((r, i) => {
        if (r.kind === 'job') return <JobCardRow key={'j' + r.g.key} g={r.g} num={i + 1} onOpen={() => onCard(r.g.ids)} />
        if (r.kind === 'maint') return (
          <div key={'m' + r.m.id} className="mcard" style={{ '--stripe': '#9aa0a6' }}>
            <span className="mnum">{i + 1}</span>
            <span className="mstopicon" style={{ background: '#e8eaed', color: '#3c4043' }}><Icon name="maintenance" size={20} /></span>
            <div className="mcardtext"><b>{r.m.item}</b><small>Maintenance reminder</small></div>
          </div>
        )
        const e = r.e, C = entryLook(e), v = data.vendorById[e.vendor_id]
        return (
          <div key={'e' + e.id + i} className="mcard tap" role="button" tabIndex={0} style={{ '--stripe': C.border }} onClick={() => setEntryOpen({ e, day })}>
            <span className="mnum">{i + 1}</span>
            <span className="mstopicon" style={{ background: C.bg, color: C.fg }}><Icon name={e.kind === 'personal' ? 'calendar' : 'vendors'} size={20} /></span>
            <div className="mcardtext">
              <b>{e.label || (v ? v.name : 'Stop')}</b>
              <small>{(e.slot ?? 0) < 0 ? 'All day · ' : ''}{e.kind === 'personal' ? 'Personal' : 'Stop'}{e.repeat ? ' · repeats' : ''}{e.notes ? ` · ${e.notes}` : ''}</small>
            </div>
            <span className="mchev" aria-hidden="true">›</span>
          </div>
        )
      })}
      {!sched.length && <div className="mnone">Nothing scheduled. Tap Add to put a stop or item on this day.</div>}

      <div className="msection">Unassigned<em>{groupByJob(pool).length}</em></div>
      {groupByJob(pool).map(g => <JobCardRow key={g.key} g={g} vendor onOpen={() => onCard(g.ids)} />)}
      {!pool.length && <div className="mnone">Nothing waiting.</div>}

      {data.vendors.map(v => {
        const list = groupByJob(active.filter(x => x.loc === 'vendor' && x.vendor_id === v.id))
        if (!list.length) return null
        return (
          <section key={v.id}>
            <div className="msection">{vendorShort(v)}<em>{list.length}</em></div>
            {list.map(g => <JobCardRow key={g.key} g={g} onOpen={() => onCard(g.ids)} />)}
          </section>
        )
      })}

      {adding && <AddEntrySheet day={day} onClose={() => setAdding(false)} />}
      {entryOpen && <EntrySheet e={entryOpen.e} day={entryOpen.day} onClose={() => setEntryOpen(null)} />}
    </>
  )
}

function JobCardRow({ g, num, vendor, onOpen }) {
  const data = useData()
  const L = groupLook(g)
  return (
    <div className="mcard tap" role="button" tabIndex={0} onClick={onOpen} style={{ '--stripe': stripeOf(L) }}>
      {num != null && <span className="mnum">{num}</span>}
      <Thumb photo={data.mainPhotoByPart[g.items[0].line.part_id]} size={46} />
      <div className="mcardtext">
        <b>{jobLabel(g, data, { withVendor: vendor || num != null })}</b>
        <span className="mpill" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>{L.name}</span>
      </div>
      {g.items.some(i => i.line.issue) && <IssueTag />}
      {g.items.some(i => i.line.hot) && <HotTag />}
      <span className="mchev" aria-hidden="true">›</span>
    </div>
  )
}

/* A calendar card: each part's status, HOT, Issue, edit line; set all; move the job */
function CardSheet({ ids, onClose, onLine, onJob }) {
  const data = useData()
  const rich = useRich()
  const [busy, setBusy] = useState(false)
  const [onDay, setOnDay] = useState('')
  const its = rich.filter(x => ids.includes(x.id))
  if (!its.length) return null
  const g = groupByJob(its, { byVendor: false })[0]
  const L = groupLook(g)
  const cust = data.customerById[g.job.customer_id]
  const run = async fn => { if (busy) return; setBusy(true); try { await fn(); await data.reload() } catch (e) { alert('Could not save: ' + e.message) } setBusy(false) }
  const setStage = (list, st) => run(async () => { for (const id of list) await api.boardItem(id, { stage_id: st.id }) })
  const move = where => run(async () => {
    const fields = where === 'pool' ? { loc: 'pool', vendor_id: null, day: null, slot: null } : { loc: 'vendor', vendor_id: where, day: null, slot: null }
    for (const id of g.ids) await api.boardItem(id, fields)
    onClose()
  })
  // Put the card on a day, in the first free slot (moves the other cards of nothing)
  const putOnDay = () => run(async () => {
    const used = new Set([
      ...groupByJob(rich.filter(x => x.loc === 'day' && x.day === onDay && !g.ids.includes(x.id))).map(x => x.slot),
      ...data.bentries.filter(e => e.day === onDay).map(e => e.slot),
    ])
    let slot = 0
    while (used.has(slot)) slot++
    const have = data.bdays.find(d => d.day === onDay)?.slots ?? (isWeekend(onDay) ? 6 : 12)
    if (slot + 1 > have) await api.setDaySlots(onDay, slot + 1)
    for (const id of g.ids) await api.boardItem(id, { loc: 'day', day: onDay, slot, vendor_id: null })
    onClose()
  })
  return (
    <Sheet onClose={onClose} label="Job on the calendar" title={`Job ${g.job.job_number}`}
      extra={<span className="gjobstatus" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>{L.name}</span>}>
      <div className="drvfacts">
        <div><span>Customer</span>{cust?.name || '—'}</div>
        <div><span>Customer PO</span>{g.job.customer_po || '—'}</div>
      </div>
      {g.items.map(it => {
        const part = data.partById[it.line.part_id]
        const S0 = stageLook(it.stage)
        const v = data.vendorById[it.line.vid]
        const vd = vendDueOf(it.line), cd = custDueOf(it.line, g.job)
        return (
          <div key={it.id} className="drvjobpart" style={{ borderColor: stripeOf(S0) }}>
            <div className="mpartrow">
              <Thumb photo={data.mainPhotoByPart[it.line.part_id]} size={40} />
              <span><b>{partNo(part)}</b><small>{it.line.quantity?.toLocaleString()} pcs{v ? ` · ${vendorShort(v)}` : ''}{cd ? ` · due ${md(cd)}` : ''}{vd ? ` · vend ${md(vd)}` : ''}</small></span>
              <span className="drvjobpartstatus" style={{ background: S0.bg, color: S0.fg, borderColor: S0.border, borderStyle: S0.style }}>{S0.name}</span>
            </div>
            <div className="drvstages small">
              {data.stages.map(s => {
                const S = stageLook(s)
                const on = s.id === it.stage?.id
                return <button key={s.id} className={'drvstage' + (on ? ' on' : '')} disabled={busy || on} onClick={() => setStage([it.id], s)} style={{ background: S.bg, color: S.fg, borderColor: on ? '#1a73e8' : S.border, borderStyle: S.style }}>{on ? '✓ ' : ''}{s.name}</button>
              })}
            </div>
            <div className="mpartacts">
              <button className={'btn small issuebtn2' + (it.line.issue ? ' on' : '')} disabled={busy} onClick={() => run(() => api.setLineIssue(it.line.id, !it.line.issue))}>{it.line.issue ? 'Clear issue' : 'Mark issue'}</button>
              <button className={'btn small hotbtn2' + (it.line.hot ? ' on' : '')} disabled={busy} onClick={() => run(() => api.setLineHot(it.line.id, !it.line.hot))}>{it.line.hot ? 'Remove HOT' : 'Mark HOT'}</button>
              <button className="btn ghost small" onClick={() => onLine(it.line.id)}>Edit line</button>
            </div>
          </div>
        )
      })}
      {g.items.length > 1 && <>
        <div className="drvlbl">Set all parts to</div>
        <div className="drvstages">
          {data.stages.map(s => {
            const S = stageLook(s)
            return <button key={s.id} className="drvstage" disabled={busy} onClick={() => setStage(g.ids, s)} style={{ background: S.bg, color: S.fg, borderColor: S.border, borderStyle: S.style }}>{s.name}</button>
          })}
        </div>
      </>}
      <div className="drvlbl">Move this card</div>
      <select className="mselect" value="" onChange={e => e.target.value && move(e.target.value)} aria-label="Move this card">
        <option value="">Choose where…</option>
        <option value="pool">Unassigned</option>
        {data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <div className="mprice" style={{ marginTop: 8 }}>
        <input className="mselect" style={{ marginTop: 0 }} type="date" value={onDay} onChange={e => setOnDay(e.target.value)} aria-label="Day" />
        <button className="btn secondary" style={{ flex: 'none' }} disabled={!onDay || busy} onClick={putOnDay}>Put on day</button>
      </div>
      <p className="mhint">Put on day adds it to the first open slot. To arrange the order, use the calendar on the computer.</p>
      <button className="btn secondary mwide" onClick={() => onJob(g.job.id)}>Open job</button>
    </Sheet>
  )
}

/* Add a stop, custom or personal item to a day */
function AddEntrySheet({ day, onClose }) {
  const data = useData()
  const rich = useRich()
  const [kind, setKind] = useState('vendor')
  const [vendorId, setVendorId] = useState('')
  const [label, setLabel] = useState('')
  const [notes, setNotes] = useState('')
  const [allDay, setAllDay] = useState(false)
  const [color, setColor] = useState('')
  const [busy, setBusy] = useState(false)
  const ok = kind === 'vendor' ? !!vendorId : !!label.trim()
  const save = async () => {
    setBusy(true)
    try {
      let slot = -1
      if (!allDay) {
        const used = new Set([...groupByJob(rich.filter(x => x.loc === 'day' && x.day === day)).map(g => g.slot), ...data.bentries.filter(e => e.day === day).map(e => e.slot)])
        slot = 0
        while (used.has(slot)) slot++
        const have = data.bdays.find(d => d.day === day)?.slots ?? (isWeekend(day) ? 6 : 12)
        if (slot + 1 > have) await api.setDaySlots(day, slot + 1)
      }
      await api.boardEntry(null, {
        kind: kind === 'personal' ? 'personal' : 'stop',
        vendor_id: kind === 'vendor' ? vendorId : null,
        label: kind === 'vendor' ? (label.trim() || null) : label.trim(),
        notes: notes.trim() || null, color: color || null, day, slot, repeat: '',
      })
      await data.reload()
      onClose()
    } catch (e) { alert('Could not add: ' + e.message); setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} label="Add to the day" title={`Add to ${md(day)}`}>
      <div className="mseg">
        {[['vendor', 'Vendor stop'], ['custom', 'Custom'], ['personal', 'Personal']].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      {kind === 'vendor' && (
        <label className="mfield"><span>Vendor</span>
          <select value={vendorId} onChange={e => setVendorId(e.target.value)}><option value="">Choose a vendor…</option>{data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </label>
      )}
      <label className="mfield"><span>{kind === 'vendor' ? 'Title (optional)' : 'Title'}</span><input value={label} onChange={e => setLabel(e.target.value)} placeholder={kind === 'personal' ? 'e.g. Dentist 2pm' : 'e.g. Pick up racks'} /></label>
      <label className="mfield"><span>Description</span><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder={kind === 'personal' ? 'Only the office sees personal items' : 'The driver sees this'} /></label>
      <label className="mcheck"><input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} /> All day (top of the day)</label>
      <div className="mcolors">
        <button className={'mcolor' + (!color ? ' on' : '')} onClick={() => setColor('')} aria-label="Default color">A</button>
        {GCOLORS.map(([c, n]) => <button key={c} className={'mcolor' + (color === c ? ' on' : '')} style={{ background: c }} onClick={() => setColor(c)} aria-label={n} title={n} />)}
      </div>
      <button className="btn primary mwide" disabled={!ok || busy} onClick={save}>{busy ? 'Adding…' : 'Add'}</button>
    </Sheet>
  )
}

/* A stop / personal item: read it, change its description, or delete a one-off item */
function EntrySheet({ e, day, onClose }) {
  const data = useData()
  const v = data.vendorById[e.vendor_id]
  const [notes, setNotes] = useState(e.notes || '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api.boardEntry(e.id, { notes: notes.trim() || null }); await data.reload(); onClose() } catch (x) { alert('Could not save: ' + x.message); setBusy(false) }
  }
  const remove = async () => {
    if (!confirm('Delete this item from the calendar?')) return
    setBusy(true)
    try { await api.deleteBoardEntry(e.id); await data.reload(); onClose() } catch (x) { alert('Could not delete: ' + x.message); setBusy(false) }
  }
  return (
    <Sheet onClose={onClose} label="Calendar item" title={e.label || v?.name || 'Stop'}>
      <div className="drvfacts">
        <div><span>Day</span>{longDay(day)}{(e.slot ?? 0) < 0 ? ' · All day' : ''}</div>
        <div><span>Type</span>{e.kind === 'personal' ? 'Personal (office only)' : 'Driver stop'}{e.repeat ? ' · repeats' : ''}</div>
        {v && <div><span>Vendor</span>{v.name}</div>}
        {v && addressLines(v).length > 0 && <div><span>Address</span><a className="link" href={`https://maps.google.com/?q=${encodeURIComponent(addressLines(v).join(', '))}`} target="_blank" rel="noreferrer">{addressLines(v).join(', ')}</a></div>}
        {v?.phone && <div><span>Phone</span><a className="link" href={`tel:${v.phone}`}>{v.phone}</a></div>}
      </div>
      <label className="mfield"><span>Description</span><textarea value={notes} onChange={x => setNotes(x.target.value)} rows={4} /></label>
      <button className="btn primary mwide" disabled={busy || notes === (e.notes || '')} onClick={save}>Save</button>
      {!e.repeat && <button className="btn ghost mwide danger" disabled={busy} onClick={remove}>Delete item</button>}
      {e.repeat && <p className="mhint">This item repeats. Change or delete the series on the computer.</p>}
    </Sheet>
  )
}

/* ---------------- Jobs ---------------- */
function JobsList({ onOpen }) {
  const data = useData()
  const [q, setQ] = useState('')
  const [show, setShow] = useState('open')
  const list = data.jobs
    .filter(j => show === 'all' || j.status === show)
    .filter(j => !q.trim() || matches(q, j.job_number, j.customer_po, data.customerById[j.customer_id]?.name,
      data.lines.filter(l => l.job_id === j.id).map(l => partNo(data.partById[l.part_id])).join(' ')))
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  return (
    <>
      <label className="msearch"><Icon name="search" size={17} /><input type="search" placeholder="Job #, PO, customer or part" value={q} onChange={e => setQ(e.target.value)} /></label>
      <div className="mseg small">
        {[['open', 'Open'], ['invoiced', 'Invoiced'], ['all', 'All']].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l}</button>)}
      </div>
      {list.length > 0 && (
        <div className="mlist">
          {list.slice(0, 150).map(j => {
            const jl = data.lines.filter(l => l.job_id === j.id)
            return (
              <button key={j.id} className="mrow" onClick={() => { onOpen(j.id); window.scrollTo(0, 0) }}>
                <span>
                  <b>Job {j.job_number} {jl.some(l => l.issue) && <IssueTag />} {jl.some(l => l.hot) && <HotTag />}</b>
                  <small>{data.customerById[j.customer_id]?.name || 'No customer'}{j.customer_po ? ` · PO ${j.customer_po}` : ''} · {jl.length} part{jl.length === 1 ? '' : 's'}</small>
                </span>
                <em className="cc">{money(Number(j.customer_total) || 0)}</em>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
      )}
      {!list.length && <div className="mempty"><Icon name="jobs" size={30} /><div>No jobs match.</div></div>}
    </>
  )
}

function JobDetail({ id, onLine, onPhoto }) {
  const data = useData()
  const job = data.jobById[id]
  if (!job) return <div className="mnone">This job was deleted.</div>
  const cust = data.customerById[job.customer_id]
  const jl = data.lines.filter(l => l.job_id === id).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
  const ct = jl.reduce((s, l) => s + custAmt(l), 0)
  const vt = jl.reduce((s, l) => s + vendAmt(l), 0)
  const status = async st => { try { await api.setJobStatus(job.id, st); await data.reload() } catch (e) { alert('Could not save: ' + e.message) } }
  return (
    <>
      <div className="mjobhead">
        <div>{cust?.name || 'No customer'}</div>
        <small>PO {job.customer_po || 'none'} · Created {dateFmt(job.created_at)} · <b>{job.status === 'invoiced' ? 'Invoiced' : 'Open'}</b></small>
      </div>
      <div className="mstats">
        <div><span>Customer</span><b className="cc">{money(ct)}</b></div>
        <div><span>Vendor</span><b className="vc">{money(vt)}</b></div>
        <div><span>Margin</span><b className="mc">{money(ct - vt)}</b></div>
      </div>
      <div className="msection">Parts<em>{jl.length}</em></div>
      {jl.map(l => {
        const p = data.partById[l.part_id]
        const v = data.vendorById[l.vid]
        const cd = l.due_date || job.due_date, vd = l.vendor_due_date
        return (
          <div key={l.id} className="mcard tap mline" role="button" tabIndex={0} onClick={() => onLine(l.id)} style={{ '--stripe': l.issue ? '#d93025' : l.hot ? '#f9ab00' : '#c7c7cc' }}>
            <Thumb photo={data.mainPhotoByPart[l.part_id]} size={46} onClick={e => { e.stopPropagation(); const ph = data.mainPhotoByPart[l.part_id]; if (ph) onPhoto(ph) }} />
            <div className="mcardtext">
              <b>{partNo(p) || '(deleted part)'} {l.issue && <IssueTag />} {l.hot && <HotTag />}</b>
              <small>{l.quantity?.toLocaleString()} pcs · {l.finish || p?.finish || 'no finish'}</small>
              <small>{v ? v.name : 'No vendor'}{cd ? ` · due ${md(cd)}` : ''}{vd ? ` · vend ${md(vd)}` : ''}</small>
              <small><span className="cc">{money(custAmt(l))}</span> · <span className="vc">{l.cost_type === 'group' ? 'in lot' : money(vendAmt(l))}</span></small>
            </div>
            <span className="mchev" aria-hidden="true">›</span>
          </div>
        )
      })}
      {job.notes && <><div className="msection">Job notes</div><div className="mnote">{job.notes}</div></>}
      <div className="mbtnrow">
        {job.status === 'open'
          ? <button className="btn secondary mwide" onClick={() => status('invoiced')}>Mark as invoiced</button>
          : <button className="btn secondary mwide" onClick={() => status('open')}>Reopen job</button>}
      </div>
      <p className="mhint">Tap a part to edit it. Adding parts, printing and vendor POs are on the computer.</p>
    </>
  )
}

/* Edit one job line: qty, prices, vendor, due dates, finish, HOT, Issue */
function LineSheet({ id, onClose }) {
  const data = useData()
  const l = data.lines.find(x => x.id === id)
  const [f, setF] = useState(() => l ? {
    quantity: String(l.quantity ?? ''), finish: l.finish || '', price_type: l.price_type || 'each', customer_price: l.customer_price ?? '',
    vendor_id: l.vendor_id || '', cost_type: l.cost_type || 'each', vendor_price: l.vendor_price ?? '', due_date: l.due_date || '', vendor_due_date: l.vendor_due_date || '',
    hot: !!l.hot, issue: !!l.issue,
  } : null)
  const [busy, setBusy] = useState(false)
  if (!l || !f) return null
  const p = data.partById[l.part_id]
  const job = data.jobById[l.job_id]
  const set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const n = v => (v === '' || v === null ? null : Number(v))
  const save = async () => {
    const qty = parseInt(f.quantity)
    if (!qty || qty < 1) { alert('Quantity must be at least 1'); return }
    setBusy(true)
    try {
      await api.updateLine(l.id, {
        quantity: qty, finish: f.finish.trim() || null, price_type: f.price_type, customer_price: n(f.customer_price),
        vendor_id: f.vendor_id || null, vendor_price: f.cost_type === 'group' ? l.vendor_price : n(f.vendor_price),
        ...(f.cost_type === 'group' ? {} : { cost_type: f.cost_type }),
        due_date: f.due_date || null, vendor_due_date: f.vendor_due_date || null, hot: f.hot, issue: f.issue,
      })
      await data.reload()
      onClose()
    } catch (e) { alert('Could not save: ' + e.message); setBusy(false) }
  }
  const preview = { ...l, quantity: parseInt(f.quantity) || 0, price_type: f.price_type, customer_price: n(f.customer_price), cost_type: f.cost_type, vendor_price: n(f.vendor_price) }
  return (
    <Sheet onClose={onClose} label="Edit line" title={partNo(p) || 'Part'} extra={<small className="muted">Job {job?.job_number}</small>}>
      <div className="mgrid2">
        <label className="mfield"><span>Qty (pcs)</span><input type="number" inputMode="numeric" min="1" value={f.quantity} onChange={set('quantity')} /></label>
        <label className="mfield"><span>Vendor</span><select value={f.vendor_id} onChange={set('vendor_id')}><option value="">None</option>{data.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      </div>
      <label className="mfield"><span>Finish</span>
        <input list="mfinishes" value={f.finish} onChange={set('finish')} placeholder={p?.finish || 'Choose or type a finish'} />
        <datalist id="mfinishes">{data.finishes.map(x => <option key={x.id} value={x.name} />)}</datalist>
      </label>
      <div className="mgrid2">
        <label className="mfield"><span>Cust price</span>
          <div className="mprice"><select value={f.price_type} onChange={set('price_type')}><option value="each">Each</option><option value="lot">Lot</option></select><input type="number" inputMode="decimal" step="0.01" value={f.customer_price} onChange={set('customer_price')} /></div>
        </label>
        <label className="mfield"><span>Vendor cost</span>
          {f.cost_type === 'group'
            ? <div className="mhint" style={{ margin: '8px 0' }}>In a lot charge (change on the computer)</div>
            : <div className="mprice"><select value={f.cost_type} onChange={set('cost_type')}><option value="each">Each</option><option value="lot">Lot</option></select><input type="number" inputMode="decimal" step="0.01" value={f.vendor_price} onChange={set('vendor_price')} /></div>}
        </label>
      </div>
      <div className="mgrid2">
        <label className="mfield"><span>Customer due</span><input type="date" value={f.due_date} onChange={set('due_date')} /></label>
        <label className="mfield"><span>Vendor due</span><input type="date" value={f.vendor_due_date} onChange={set('vendor_due_date')} /></label>
      </div>
      <div className="mgrid2">
        <label className={'mcheck hotcheck2' + (f.hot ? ' on' : '')}><input type="checkbox" checked={f.hot} onChange={set('hot')} /> HOT</label>
        <label className={'mcheck issuecheck2' + (f.issue ? ' on' : '')}><input type="checkbox" checked={f.issue} onChange={set('issue')} /> Issue</label>
      </div>
      <div className="mtotals"><span>Amount <b className="cc">{money(custAmt(preview))}</b></span><span>Vendor <b className="vc">{f.cost_type === 'group' ? 'in lot' : money(vendAmt(preview))}</b></span><span>Margin <b className="mc">{f.cost_type === 'group' ? '—' : money(custAmt(preview) - vendAmt(preview))}</b></span></div>
      <button className="btn primary mwide" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </Sheet>
  )
}

/* ---------------- Look up ---------------- */
function LookUp({ look, setLook, onPhoto, onJob }) {
  const data = useData()
  const [kind, setKind] = useState('parts')
  const [q, setQ] = useState('')
  if (look?.kind === 'part') return <PartView id={look.id} onPhoto={onPhoto} onJob={onJob} />
  if (look?.kind === 'customer' || look?.kind === 'vendor') return <ContactView kind={look.kind} id={look.id} onJob={onJob} />
  const term = q.trim()
  const rows = kind === 'parts'
    ? data.parts.filter(p => !term || matches(q, p.part_number, p.rev, p.finish, p.material, data.customerById[p.customer_id]?.name)).slice(0, 120)
    : (kind === 'customers' ? data.customers : data.vendors).filter(c => !term || matches(q, c.name, c.short_name, c.contact_name, c.phone, c.city))
  return (
    <>
      <div className="mseg">
        {[['parts', 'Parts'], ['customers', 'Customers'], ['vendors', 'Vendors']].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setQ('') }}>{l}</button>)}
      </div>
      <label className="msearch"><Icon name="search" size={17} /><input type="search" placeholder={kind === 'parts' ? 'Part #, finish or customer' : 'Name, contact, phone or town'} value={q} onChange={e => setQ(e.target.value)} /></label>
      {rows.length > 0 && (
        <div className="mlist">
          {rows.map(r => kind === 'parts'
            ? (
              <button key={r.id} className="mrow" onClick={() => { setLook({ kind: 'part', id: r.id }); window.scrollTo(0, 0) }}>
                <Thumb photo={data.mainPhotoByPart[r.id]} size={36} />
                <span><b>{partNo(r)}</b><small>{data.customerById[r.customer_id]?.name || 'No customer'}{r.finish ? ` · ${r.finish}` : ''}</small></span>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            )
            : (
              <button key={r.id} className="mrow" onClick={() => { setLook({ kind: kind === 'customers' ? 'customer' : 'vendor', id: r.id }); window.scrollTo(0, 0) }}>
                <span><b>{r.name}</b><small>{[r.contact_name, r.phone, r.city].filter(Boolean).join(' · ') || ' '}</small></span>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            ))}
        </div>
      )}
      {!rows.length && <div className="mempty"><Icon name="search" size={30} /><div>Nothing matches.</div></div>}
    </>
  )
}

function PartView({ id, onPhoto, onJob }) {
  const data = useData()
  const p = data.partById[id]
  if (!p) return <div className="mnone">This part was deleted.</div>
  const pics = data.photos.filter(x => x.part_id === id)
  const hist = data.lines.filter(l => l.part_id === id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  return (
    <>
      <div className="mlist mfactslist">
        <div className="mrowstatic"><span>Customer</span><b>{data.customerById[p.customer_id]?.name || '—'}</b></div>
        <div className="mrowstatic"><span>Finish</span><b>{p.finish || '—'}</b></div>
        {p.material && <div className="mrowstatic"><span>Material</span><b>{p.material}</b></div>}
        <div className="mrowstatic"><span>Main vendor</span><b>{data.vendorById[p.usual_partner_id]?.name || '—'}</b></div>
        <div className="mrowstatic"><span>Price</span><b><span className="cc">{p.customer_price != null ? unit(p.customer_price) : '—'}</span> · <span className="vc">{p.vendor_price != null ? unit(p.vendor_price) : '—'}</span></b></div>
        {p.notes && <div className="mrowstatic"><span>Notes</span><b style={{ fontWeight: 400 }}>{p.notes}</b></div>}
      </div>
      {pics.length > 0 && <>
        <div className="msection">Photos<em>{pics.length}</em></div>
        <div className="phgrid">{pics.map(x => <button key={x.id} className="phcell" onClick={() => onPhoto(x)} aria-label="Open photo"><img src={x.thumb_path || x.storage_path} alt="" loading="lazy" /></button>)}</div>
      </>}
      <div className="msection">History<em>{hist.length}</em></div>
      {hist.length > 0 && (
        <div className="mlist">
          {hist.slice(0, 40).map(l => {
            const j = data.jobById[l.job_id]
            return (
              <button key={l.id} className="mrow" onClick={() => j && onJob(j.id)}>
                <span><b>Job {j?.job_number || '?'}</b><small>{dateFmt(l.created_at)} · {l.quantity?.toLocaleString()} pcs · {data.vendorById[l.vid]?.name || 'no vendor'}</small></span>
                <em className="cc">{l.price_type === 'lot' ? `Lot ${money(l.customer_price)}` : unit(l.customer_price)}</em>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
      )}
      {!hist.length && <div className="mnone">Not on any job yet.</div>}
    </>
  )
}

function ContactView({ kind, id, onJob }) {
  const data = useData()
  const r = (kind === 'customer' ? data.customerById : data.vendorById)[id]
  if (!r) return <div className="mnone">Not found.</div>
  const addr = addressLines(r)
  const emails = emailsOf(r)
  const jobs = kind === 'customer'
    ? data.jobs.filter(j => j.customer_id === id && j.status === 'open')
    : data.jobs.filter(j => j.status === 'open' && data.lines.some(l => l.job_id === j.id && l.vid === id))
  return (
    <>
      <div className="mlist mfactslist">
        {r.contact_name && <div className="mrowstatic"><span>Contact</span><b>{r.contact_name}</b></div>}
        {r.phone && <a className="mrowstatic mlink" href={`tel:${r.phone}`}><span><Icon name="phone" size={15} /> Phone</span><b>{r.phone}</b></a>}
        {emails.map(e => <a key={e.email} className="mrowstatic mlink" href={`mailto:${e.email}`}><span><Icon name="mail" size={15} /> {e.label || 'Email'}</span><b>{e.email}</b></a>)}
        {addr.length > 0 && <a className="mrowstatic mlink" href={`https://maps.google.com/?q=${encodeURIComponent(addr.join(', '))}`} target="_blank" rel="noreferrer"><span><Icon name="pin" size={15} /> Address</span><b>{addr.join(', ')}</b></a>}
        {kind === 'customer' && <div className="mrowstatic"><span>Terms</span><b>{Number(r.terms_days ?? 30) ? `Net ${r.terms_days ?? 30}` : 'Due on receipt'}</b></div>}
        {r.notes && <div className="mrowstatic"><span>Notes</span><b style={{ fontWeight: 400 }}>{r.notes}</b></div>}
      </div>
      <div className="msection">Open jobs<em>{jobs.length}</em></div>
      {jobs.length > 0 && (
        <div className="mlist">
          {jobs.map(j => (
            <button key={j.id} className="mrow" onClick={() => onJob(j.id)}>
              <span><b>Job {j.job_number}</b><small>{kind === 'vendor' ? (data.customerById[j.customer_id]?.name || '') + ' · ' : ''}PO {j.customer_po || 'none'}</small></span>
              <em className="cc">{money(Number(j.customer_total) || 0)}</em>
              <span className="mchev" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}
      {!jobs.length && <div className="mnone">No open jobs.</div>}
    </>
  )
}

/* ---------------- More ---------------- */
function MoreTab() {
  const toDesktop = () => { window.location.href = '/?desktop=1' }
  return (
    <>
      <div className="mlist">
        <div className="mrow mnotesrow"><SharedNotes who="Office" /><span className="muted small">Shared with the driver</span></div>
        <a className="mrow" href="/photos"><span><b>Add photos to parts</b><small>Take or choose photos for any part</small></span><span className="mchev" aria-hidden="true">›</span></a>
        <a className="mrow" href="/driver"><span><b>Driver page</b><small>See what the driver sees</small></span><span className="mchev" aria-hidden="true">›</span></a>
        <button className="mrow" onClick={toDesktop}><span><b>Desktop site</b><small>The full office app (best on a computer)</small></span><span className="mchev" aria-hidden="true">›</span></button>
      </div>
      <p className="mhint">Building jobs, printing paperwork, vendor POs, Profit, Maintenance and Settings are on the desktop site.</p>
    </>
  )
}
