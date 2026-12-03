import { useMemo, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { matches } from '../lib/format'
import { HelpButton, Icon } from './ui'

/*
  Photo helper (phone). Only finds parts and adds or deletes their photos.
  No prices, no other editing, no other pages.
*/
export default function PhotoHelper() {
  const data = useData()
  const [tab, setTab] = useState('jobs')
  const [jobId, setJobId] = useState(null)
  const [partId, setPartId] = useState(null)
  const [q, setQ] = useState('')

  if (!data.loaded) return <div className="ph"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="ph"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const { jobs, lines, partById, customerById, photos } = data
  const custName = id => { const c = customerById[id]; return c ? c.short_name || c.name : 'No customer' }
  const photoCount = pid => photos.filter(p => p.part_id === pid).length

  if (partId) return <PartPhotos partId={partId} jobId={jobId} onBack={() => setPartId(null)} />

  const openJobs = jobs.filter(j => j.status === 'open')
  const job = jobId && jobs.find(j => j.id === jobId)

  return (
    <div className="ph">
      <header className="phhead">
        {job ? <button className="phback" onClick={() => setJobId(null)} aria-label="Back"><Icon name="back" /></button> : null}
        <b>{job ? `Job ${job.job_number}` : 'LIF Photos'}</b>
        <div className="spacer" />
        <HelpButton title="Photos help">
          <p>• Find the part: tap an <b>open job</b>, then the part, or use <b>Search</b> for a part number or customer.</p>
          <p>• Tap <b>Take photo</b> to use the camera, or <b>Choose photos</b> to pick from the phone’s pictures. Photos are made smaller automatically before they upload.</p>
          <p>• Tap a photo to see it bigger. You can delete it from there.</p>
          <p>• Tip: add this page to your home screen so it opens like an app.</p>
        </HelpButton>
      </header>

      {job ? (
        <>
          <div className="phsub">{custName(job.customer_id)}{job.customer_po ? ` · PO ${job.customer_po}` : ''}</div>
          {lines.filter(l => l.job_id === job.id).map(l => {
            const p = partById[l.part_id]
            if (!p) return null
            const n = photoCount(p.id)
            return (
              <button key={l.id} className="phrow" onClick={() => setPartId(p.id)}>
                <span><b>{p.part_number}</b><small>{l.finish || p.finish || ''}</small></span>
                <em className={n ? '' : 'none'}>{n ? `${n} photo${n === 1 ? '' : 's'}` : 'No photos'}</em>
              </button>
            )
          })}
        </>
      ) : (
        <>
          <div className="drvtabs">
            <button className={tab === 'jobs' ? 'on' : ''} onClick={() => setTab('jobs')}>Open jobs</button>
            <button className={tab === 'search' ? 'on' : ''} onClick={() => setTab('search')}>Search</button>
          </div>
          {tab === 'jobs' && openJobs.map(j => {
            const n = lines.filter(l => l.job_id === j.id).length
            return (
              <button key={j.id} className="phrow" onClick={() => setJobId(j.id)}>
                <span><b>Job {j.job_number}</b><small>{custName(j.customer_id)}{j.customer_po ? ` · PO ${j.customer_po}` : ''}</small></span>
                <em>{n} part{n === 1 ? '' : 's'}</em>
              </button>
            )
          })}
          {tab === 'jobs' && !openJobs.length && <div className="muted phempty">No open jobs.</div>}
          {tab === 'search' && <SearchParts q={q} setQ={setQ} onPick={setPartId} custName={custName} photoCount={photoCount} />}
        </>
      )}
    </div>
  )
}

function SearchParts({ q, setQ, onPick, custName, photoCount }) {
  const { parts } = useData()
  const res = useMemo(() => (q.trim() ? parts.filter(p => matches(q, p.part_number, custName(p.customer_id))).slice(0, 60) : []), [q, parts, custName])
  return (
    <>
      <input className="phsearch" type="search" placeholder="Part # or customer" value={q} onChange={e => setQ(e.target.value)} autoFocus />
      {res.map(p => {
        const n = photoCount(p.id)
        return (
          <button key={p.id} className="phrow" onClick={() => onPick(p.id)}>
            <span><b>{p.part_number}</b><small>{custName(p.customer_id)}{p.finish ? ` · ${p.finish}` : ''}</small></span>
            <em className={n ? '' : 'none'}>{n ? `${n} photo${n === 1 ? '' : 's'}` : 'No photos'}</em>
          </button>
        )
      })}
      {q.trim() && !res.length && <div className="muted phempty">No parts match.</div>}
    </>
  )
}

function PartPhotos({ partId, jobId, onBack }) {
  const { partById, customerById, jobs, photos, reload } = useData()
  const part = partById[partId]
  const job = jobId && jobs.find(j => j.id === jobId)
  const mine = photos.filter(p => p.part_id === partId)
  const [busy, setBusy] = useState('')
  const [view, setView] = useState(null)
  const [msg, setMsg] = useState(null)
  const cam = useRef(null), pick = useRef(null)
  const say = (text, bad) => { setMsg({ text, bad }); setTimeout(() => setMsg(null), bad ? 6000 : 2500) }

  const upload = async e => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    let ok = 0
    for (let i = 0; i < files.length; i++) {
      setBusy(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…')
      try { await api.uploadPhoto(files[i], partId); ok++ } catch (err) { say(`Upload failed: ${err.message}`, true) }
    }
    await reload()
    setBusy('')
    if (ok) say(ok === 1 ? 'Photo added' : `${ok} photos added`)
  }
  const remove = async p => {
    if (!confirm('Delete this photo? This can’t be undone.')) return
    setView(null)
    try { await api.deletePhoto(p); await reload(); say('Photo deleted') } catch (err) { say('Could not delete: ' + err.message, true) }
  }

  if (!part) return <div className="ph"><button className="btn secondary" onClick={onBack}>Back</button></div>
  const cust = customerById[part.customer_id]
  return (
    <div className="ph">
      <header className="phhead">
        <button className="phback" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
        <b>{part.part_number}</b>
      </header>
      <div className="phsub">{cust ? cust.short_name || cust.name : 'No customer'}{part.finish ? ` · ${part.finish}` : ''}{job ? ` · Job ${job.job_number}` : ''}</div>

      <div className="phbtns">
        <button className="btn primary" disabled={!!busy} onClick={() => cam.current?.click()}><Icon name="camera" size={18} /> Take photo</button>
        <button className="btn secondary" disabled={!!busy} onClick={() => pick.current?.click()}><Icon name="plus" size={18} /> Choose photos</button>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={upload} />
        <input ref={pick} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={upload} />
      </div>
      {busy && <div className="phbusy">{busy}</div>}
      {msg && <div className={'phmsg' + (msg.bad ? ' bad' : '')}>{msg.text}</div>}

      <div className="phgrid">
        {mine.map(p => (
          <button key={p.id} className="phcell" onClick={() => setView(p)} aria-label="Open photo">
            <img src={p.thumb_path || p.storage_path} alt={p.caption || ''} loading="lazy" />
            {p.is_main && <i>Main</i>}
          </button>
        ))}
      </div>
      {!mine.length && !busy && <div className="muted phempty">No photos yet.</div>}

      {view && (
        <div className="lightbox phlight" onClick={() => setView(null)}>
          <img src={view.storage_path} alt="" onClick={e => e.stopPropagation()} />
          {view.caption && <div style={{ color: '#fff' }}>{view.caption}</div>}
          <div className="phlightbtns" onClick={e => e.stopPropagation()}>
            <button className="btn danger" onClick={() => remove(view)}><Icon name="trash" size={16} /> Delete</button>
            <button className="btn secondary" onClick={() => setView(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
