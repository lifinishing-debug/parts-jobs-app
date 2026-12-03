import { useState } from 'react'
import { useData } from '../lib/data'
import { addDays, dow, isWeekend, longDay, md, occursOn, today, weekDays, weekStart } from '../lib/dates'
import { entryLook, partLabel, stageLook, vendorShort } from '../lib/board'
import { HelpButton, HotTag, Thumb } from './ui'
import DatePickerButton from './DatePicker'

/*
  Driver view (phone). Read only. Shows stops and parts in slot order for a day,
  and what is at each vendor. Never shows prices, jobs, Unassigned or personal items.
*/
export default function Driver() {
  const data = useData()
  const [tab, setTab] = useState('day')
  const [day, setDay] = useState(today())
  const [photo, setPhoto] = useState(null)

  if (!data.loaded) return <div className="drv"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="drv"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const { stageById, stageByKey, lineById, jobById, vendors, vendorById, mainPhotoByPart } = data
  const items = data.bitems.map(it => {
    const line = lineById[it.job_part_id]
    return { ...it, line, job: line && jobById[line.job_id], stage: stageById[it.stage_id] || stageByKey.new }
  }).filter(x => x.line && x.job && x.loc !== 'cleared' && x.stage?.key !== 'done' && x.loc !== 'pool')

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

  const PartRow = ({ x }) => {
    const L = stageLook(x.stage)
    const ph = mainPhotoByPart[x.line.part_id]
    return (
      <div className="drvrow" style={{ background: L.bg, color: L.fg, borderColor: L.border, borderStyle: L.style }}>
        <Thumb photo={ph} size={44} onClick={ph ? () => setPhoto(ph) : undefined} />
        <div className="drvtext">
          <b>{partLabel(x.line, data, { withJob: false })}</b>
          <small>{L.name}</small>
        </div>
        {x.line.hot && <HotTag />}
      </div>
    )
  }

  const sched = scheduleFor(day)
  const marks = new Set([...items.filter(x => x.loc === 'day' && x.day).map(x => x.day), ...data.bentries.filter(e => e.kind === 'stop' && !e.repeat).map(e => e.day)])

  return (
    <div className="drv">
      <header className="drvhead">
        <b>LIF Driver</b>
        <div className="spacer" />
        <HelpButton title="Driver help">
          <p>• <b>Schedule</b> shows your stops for the chosen day, in order. Light blue is a stop; parts show in the color the office gave them.</p>
          <p>• Tap the week button to open a month calendar and pick any day (days with stops have a dot). Use ‹ › to move a week at a time, then tap a day.</p>
          <p>• <b>Vendors</b> shows what is at each vendor right now.</p>
          <p>• Tap a part’s picture to see it larger.</p>
          <p>• This screen is view only. Call the office for changes.</p>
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
                <div className="drvrow" style={{ background: entryLook(r.e).bg, color: entryLook(r.e).fg, borderColor: entryLook(r.e).border }}>
                  <div className="drvtext"><b>{r.e.label || vendorById[r.e.vendor_id]?.name || 'Stop'}</b><small>{(r.e.slot ?? 0) < 0 ? 'All day · ' : ''}Stop{r.e.notes ? ` · ${r.e.notes}` : ''}</small></div>
                </div>
              </div>
            )
            : <div key={'p' + r.x.id} className="drvnumwrap"><span className="drvnum">{i + 1}</span><PartRow x={r.x} /></div>)}
          {!sched.length && <div className="muted" style={{ padding: 20, textAlign: 'center' }}>Nothing scheduled.</div>}
        </>
      )}

      {tab === 'vendors' && vendors.map(v => {
        const list = items.filter(x => x.loc === 'vendor' && x.vendor_id === v.id)
        return (
          <section key={v.id} className="drvvendor">
            <h3>{v.name}{v.short_name && v.short_name !== v.name ? <small> ({vendorShort(v)})</small> : null}<em>{list.length}</em></h3>
            {list.map(x => <PartRow key={x.id} x={x} />)}
            {!list.length && <div className="muted small" style={{ padding: '4px 2px 10px' }}>Nothing here.</div>}
          </section>
        )
      })}

      {photo && (
        <div className="lightbox" onClick={() => setPhoto(null)}>
          <img src={photo.storage_path} alt="Part" />
          <button aria-label="Close">×</button>
        </div>
      )}
    </div>
  )
}
