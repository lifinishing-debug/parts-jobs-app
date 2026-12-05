import { partNo } from '../lib/partno'
import { useState } from 'react'
import { api, useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, today, weekDays, weekStart } from '../lib/dates'
import { entryLook, groupByJob, groupLook, jobLabel, partLabel, stageLook, vendDueOf, vendorShort } from '../lib/board'
import { HelpButton, HotTag, IssueTag, Thumb } from './ui'
import DatePickerButton from './DatePicker'
import SharedNotes, { LiveDot } from './SharedNotes'
import { AccountButton } from './Login'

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
  const [openJob, setOpenJob] = useState(null) // board item ids of the job whose parts are showing
  const [saving, setSaving] = useState(false)
  const [stopOpen, setStopOpen] = useState(null) // { id, day } of the stop whose details are showing

  if (!data.loaded) return <div className="drv"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="drv"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const { stageById, stageByKey, lineById, jobById, vendors, vendorById, mainPhotoByPart } = data
  const items = data.bitems.map(it => {
    const line = lineById[it.job_part_id]
    return { ...it, line, job: line && jobById[line.job_id], stage: stageById[it.stage_id] || stageByKey.new }
  }).filter(x => x.line && x.job && x.loc !== 'cleared' && x.loc !== 'pool')
  // Delivered parts stay on their day (so the driver sees what he marked). They leave the vendor
  // lists only once every part of their job is delivered (same rule as the office calendar).
  const allDone = new Map()
  data.bitems.filter(it => it.loc !== 'cleared').forEach(it => {
    const line = lineById[it.job_part_id]
    if (!line) return
    const st = stageById[it.stage_id] || stageByKey.new
    allDone.set(line.job_id, (allDone.get(line.job_id) ?? true) && st?.key === 'done')
  })
  const atVendor = items.filter(x => !allDone.get(x.job.id))

  const thisWeek = weekStart(today())
  const weekOf = weekStart(day)
  const days = weekDays(weekOf)

  const scheduleFor = d => {
    const rows = [
      ...groupByJob(items.filter(x => x.loc === 'day' && x.day === d)).map(g => ({ slot: g.slot ?? 0, kind: 'job', g })),
      ...data.bentries.filter(e => e.kind === 'stop' && occursOn(e, d)).map(e => ({ slot: e.slot ?? 0, kind: 'stop', e })),
    ]
    return rows.sort((a, b) => a.slot - b.slot)
  }

  const PartRow = ({ x }) => {
    const L = stageLook(x.stage)
    const ph = mainPhotoByPart[x.line.part_id]
    return (
      <div className="drvrow tap" role="button" tabIndex={0} onClick={() => setOpen(x.id)} style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>
        <Thumb photo={ph} size={44} />
        <div className="drvtext">
          <b>{partLabel(x.line, data, { withJob: false })}</b>
          <small>{x.stage?.key === 'done' ? '✓ ' : ''}{L.name}</small>
        </div>
        {x.line.issue && <IssueTag />}
        {x.line.hot && <HotTag />}
        <span className="drvchev" aria-hidden="true">›</span>
      </div>
    )
  }

  // A job with one part shows as that part; a job with several opens a list of its parts
  const JobRow = ({ g }) => {
    if (g.items.length === 1) return <PartRow x={g.items[0]} />
    const L = groupLook(g)
    return (
      <div className={'drvrow tap' + (L.mixed ? ' mixed' : '')} role="button" tabIndex={0} onClick={() => setOpenJob(g.ids)} style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>
        <Thumb photo={mainPhotoByPart[g.items[0].line.part_id]} size={44} />
        <div className="drvtext">
          <b>{jobLabel(g, data, { withVendor: tab !== 'vendors' })}</b>
          <small>{L.name}{L.differs ? ' (parts differ, tap to see)' : ''}</small>
        </div>
        {g.items.some(i => i.line.issue) && <IssueTag />}
        {g.items.some(i => i.line.hot) && <HotTag />}
        <span className="drvchev" aria-hidden="true">›</span>
        {L.mixed && <span className="gbars" aria-hidden="true">{L.bars.map((c, i) => <i key={i} style={{ background: c }} />)}</span>}
      </div>
    )
  }
  const saveStage = async (ids, st) => {
    if (saving) return
    setSaving(true)
    try { for (const id of ids) await api.boardItem(id, { stage_id: st.id }); await data.reload() } catch (e) { alert('Could not save: ' + e.message) }
    setSaving(false)
  }

  const sched = scheduleFor(day)
  const marks = new Set([...items.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...data.bentries.filter(e => e.kind === 'stop' && !e.repeat).map(e => e.day)])

  return (
    <div className="drv">
      <header className="drvhead">
        <b>LIF Driver</b>
        <div className="spacer" />
        <LiveDot />
        <SharedNotes who="Driver" />
        <AccountButton here="driver" compact />
        <HelpButton title="Driver help">
          <p>• <b>Schedule</b> shows your stops for the chosen day, in order. Light blue is a stop; parts show in the color the office gave them.</p>
          <p>• Tap the week button to open a month calendar and pick any day (days with stops have a dot). Use ‹ › to move a week at a time, then tap a day.</p>
          <p>• <b>Vendors</b> shows what is at each vendor right now.</p>
          <p>• Each row is a <b>job</b>. A job with one part opens that part. A job with several parts opens a list: change each part’s <b>status</b> (color), or use <b>Set all parts to</b>. The job shows the status of the part that is furthest behind.</p>
          <p>• Tap a part to see its details and photos. Tap a photo to see it larger.</p>
          <p>• Tap a stop to see its description. You can add to it or change it.</p>
          <p>• <b>Notes</b> is a notepad shared with the office. A dot means the office wrote something new.</p>
          <p>• If something is wrong with a part, open it and tap <b>Mark an issue</b>. A red ISSUE tag shows for you and the office until it’s cleared.</p>
          <p>• You can change a part’s status, mark an issue, a stop’s description and the shared notes. Call the office for anything else.</p>
        </HelpButton>
      </header>

      <div className="drvtabs">
        <button className={tab === 'day' ? 'on' : ''} onClick={() => setTab('day')}>Schedule</button>
        <button className={tab === 'vendors' ? 'on' : ''} onClick={() => setTab('vendors')}>Vendors</button>
      </div>

      {tab === 'day' && (
        <>
          <div className="drvweeks">
            <button aria-label="Previous week" className="drvstep" onClick={() => setDay(addDays(day, -7))}>‹</button>
            <DatePickerButton className="drvpick" label={weekOf === thisWeek ? 'This week' : weekOf === addDays(thisWeek, 7) ? 'Next week' : `Week of ${md(weekOf)}`} value={day} week marks={marks} onPick={setDay} />
            <button aria-label="Next week" className="drvstep" onClick={() => setDay(addDays(day, 7))}>›</button>
            {day !== today() && <button className="drvtoday" onClick={() => setDay(today())}>Today</button>}
          </div>
          <div className="drvdays">
            {days.map(d => (
              <button key={d} className={(d === day ? 'on ' : '') + (isWeekend(d) ? 'wk' : '')} onClick={() => setDay(d)}>
                <span>{dow(d)}</span><b>{md(d)}</b>
                {scheduleFor(d).length > 0 && <i>{scheduleFor(d).length}</i>}
              </button>
            ))}
          </div>
          <h2 className="drvday">{longDay(day)}{day === today() ? ' · Today' : ''}</h2>
          {sched.map((r, i) => r.kind === 'stop'
            ? (
              <div key={'s' + r.e.id + i} className="drvnumwrap"><span className="drvnum">{i + 1}</span>
                <div className="drvrow tap" role="button" tabIndex={0} onClick={() => setStopOpen({ id: r.e.id, day })} style={{ background: entryLook(r.e).bg, color: entryLook(r.e).fg, borderColor: entryLook(r.e).border }}>
                  <div className="drvtext"><b>{r.e.label || vendorById[r.e.vendor_id]?.name || 'Stop'}</b><small>{(r.e.slot ?? 0) < 0 ? 'All day · ' : ''}Stop{r.e.notes ? ` · ${r.e.notes}` : ''}</small></div>
                  <span className="drvchev" aria-hidden="true">›</span>
                </div>
              </div>
            )
            : <div key={'j' + r.g.key} className="drvnumwrap"><span className="drvnum">{i + 1}</span><JobRow g={r.g} /></div>)}
          {!sched.length && <div className="muted" style={{ padding: 20, textAlign: 'center' }}>Nothing scheduled.</div>}
        </>
      )}

      {tab === 'vendors' && vendors.map(v => {
        const list = groupByJob(atVendor.filter(x => x.loc === 'vendor' && x.vendor_id === v.id))
        if (!v.starred && !list.length) return null
        return (
          <section key={v.id} className="drvvendor">
            <h3>{v.name}{v.short_name && v.short_name !== v.name ? <small> ({vendorShort(v)})</small> : null}<em>{list.length}</em></h3>
            {list.map(g => <JobRow key={g.key} g={g} />)}
            {!list.length && <div className="muted small" style={{ padding: '4px 2px 10px' }}>Nothing here.</div>}
          </section>
        )
      })}

      {openJob && !open && (() => {
        const its = items.filter(i => openJob.includes(i.id))
        if (!its.length) return null
        const g = groupByJob(its)[0]
        const cust = data.customerById[g.job.customer_id]
        const L = groupLook(g)
        return (
          <div className="drvsheetwrap" onClick={() => setOpenJob(null)}>
            <div className="drvsheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="Job parts">
              <div className="drvsheethead">
                <b>Job {g.job.job_number}</b>
                <span className="gjobstatus" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>{L.name}</span>
                <div className="spacer" />
                <button className="phback" onClick={() => setOpenJob(null)} aria-label="Close">×</button>
              </div>
              <div className="drvfacts"><div><span>Customer</span>{cust?.name || '—'}</div><div><span>Parts</span>{g.items.length}</div></div>
              {g.items.map(x => {
                const part = data.partById[x.line.part_id]
                const S0 = stageLook(x.stage)
                return (
                  <div key={x.id} className="drvjobpart" style={{ borderColor: S0.bg.toLowerCase() === '#ffffff' || S0.bg.toLowerCase() === '#fff' ? S0.border : S0.bg }}>
                    <button className="drvjobparthead" onClick={() => setOpen(x.id)}>
                      <Thumb photo={mainPhotoByPart[x.line.part_id]} size={40} />
                      <span><b>{partNo(part)}</b><small>{x.line.quantity?.toLocaleString()} pcs · {x.line.finish || part?.finish || ''}</small></span>
                      <span className="drvjobpartstatus" style={{ background: S0.bg, color: S0.fg, borderColor: S0.border, borderStyle: S0.style }}>{S0.name}</span>
                      <span className="drvchev" aria-hidden="true">›</span>
                    </button>
                    <div className="drvstages small">
                      {data.stages.filter(s => s.key !== 'new').map(s => {
                        const S = stageLook(s)
                        const on = s.id === x.stage?.id
                        return <button key={s.id} className={'drvstage' + (on ? ' on' : '')} disabled={saving || on} onClick={() => saveStage([x.id], s)} style={{ background: S.bg, color: S.fg, borderColor: on ? '#1a73e8' : S.border, borderStyle: S.style }}>{on ? '✓ ' : ''}{s.name}</button>
                      })}
                    </div>
                  </div>
                )
              })}
              <div className="drvlbl">Set all parts to</div>
              <div className="drvstages">
                {data.stages.filter(s => s.key !== 'new').map(s => {
                  const S = stageLook(s)
                  return <button key={s.id} className="drvstage" disabled={saving} onClick={() => saveStage(g.ids, s)} style={{ background: S.bg, color: S.fg, borderColor: S.border, borderStyle: S.style }}>{s.name}</button>
                })}
              </div>
            </div>
          </div>
        )
      })()}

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
          <div className="drvsheetwrap" onClick={() => setOpen(null)}>
            <div className="drvsheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="Part details">
              <div className="drvsheethead">
                <b>{partNo(part)}</b>{x.line.issue && <IssueTag />}{x.line.hot && <HotTag />}
                <div className="spacer" />
                <button className="phback" onClick={() => setOpen(null)} aria-label="Close">×</button>
              </div>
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
              <button className={'drvissue' + (x.line.issue ? ' on' : '')} disabled={saving} onClick={async () => { setSaving(true); try { await api.setLineIssue(x.line.id, !x.line.issue); await data.reload() } catch (e) { alert('Could not save: ' + e.message) } setSaving(false) }}>
                {x.line.issue ? '✓ Issue marked — tap to clear' : 'Mark an issue with this part'}
              </button>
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
            </div>
          </div>
        )
      })()}

      {stopOpen && <StopSheet id={stopOpen.id} day={stopOpen.day} onClose={() => setStopOpen(null)} />}

      {photo && (
        <div className="lightbox" onClick={() => setPhoto(null)}>
          <img src={photo.storage_path} alt="Part" />
          <button aria-label="Close">×</button>
        </div>
      )}
    </div>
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
    <div className="drvsheetwrap" onClick={onClose}>
      <div className="drvsheet" onClick={ev => ev.stopPropagation()} role="dialog" aria-label="Stop details">
        <div className="drvsheethead">
          <b>{e.label || v?.name || 'Stop'}</b>
          <div className="spacer" />
          <button className="phback" onClick={onClose} aria-label="Close">×</button>
        </div>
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
      </div>
    </div>
  )
}
