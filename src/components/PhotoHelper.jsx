import { useMemo, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { matches } from '../lib/format'
import { HelpButton, Icon } from './ui'
import { MobilePage, Tab } from './Mobile'

/*
  Photo helper (phone). Only finds parts and adds or deletes their photos.
  No prices, no other editing, no other pages.
*/
export default function PhotoHelper() {
  const data = useData()
  const [tab, setTab] = useState('parts')
  const [jobId, setJobId] = useState(null)
  const [partId, setPartId] = useState(null)
  const [q, setQ] = useState('')

  if (!data.loaded) return <div className="mob"><div className="loading">Loading…</div></div>
  if (data.error) return <div className="mob"><div className="card errorcard">Couldn’t load. <button className="btn secondary" onClick={data.reload}>Try again</button></div></div>

  const { jobs, lines, partById, customerById, photos } = data
  const custName = id => { const c = customerById[id]; return c ? c.short_name || c.name : 'No customer' }
  const photoCount = pid => photos.filter(p => p.part_id === pid).length

  if (partId) return <PartPhotos partId={partId} jobId={jobId} onBack={() => setPartId(null)} />

  const openJobs = jobs.filter(j => j.status === 'open')
  const job = jobId && jobs.find(j => j.id === jobId)

  const goTab = t => { setTab(t); setJobId(null); window.scrollTo(0, 0) }
  return (
    <MobilePage
      eyebrow={job ? custName(job.customer_id) + (job.customer_po ? ` · PO ${job.customer_po}` : '') : 'LIF Photos'}
      title={job ? `Job ${job.job_number}` : tab === 'parts' ? 'Parts' : 'Jobs'}
      left={job ? <button className="mback" onClick={() => setJobId(null)} aria-label="Back"><Icon name="back" size={20} />Jobs</button> : null}
      right={<HelpButton round title="Photos help">
          <p>• <b>Parts</b> shows every part on an open job. Type a part number or customer to find any part. <b>By job</b> lets you pick a job first. Switch between them with the buttons at the bottom.</p>
          <p>• Tap <b>Take photo</b> to use the camera, or <b>Choose photos</b> to pick from the phone’s pictures. Photos are made smaller automatically before they upload.</p>
          <p>• Tap a photo to see it bigger. You can delete it from there.</p>
          <p>• The moon / sun button at the top switches between dark and light. It starts out matching your phone’s setting.</p>
          <p>• Tip: add this page to your home screen so it opens like an app.</p>
        </HelpButton>}
      tabs={<>
        <Tab icon="parts" label="Parts" on={tab === 'parts'} onClick={() => goTab('parts')} />
        <Tab icon="jobs" label="By job" on={tab === 'jobs'} onClick={() => goTab('jobs')} />
      </>}
    >
      {job ? (
        <div className="mlist">
          {lines.filter(l => l.job_id === job.id).map(l => {
            const p = partById[l.part_id]
            if (!p) return null
            const n = photoCount(p.id)
            return (
              <button key={l.id} className="mrow" onClick={() => setPartId(p.id)}>
                <span><b>{p.part_number}</b><small>{l.finish || p.finish || ''}</small></span>
                <em className={n ? '' : 'none'}>{n ? `${n} photo${n === 1 ? '' : 's'}` : 'No photos'}</em>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
      ) : (
        <>
          {tab === 'jobs' && openJobs.length > 0 && (
            <div className="mlist">
              {openJobs.map(j => {
                const n = lines.filter(l => l.job_id === j.id).length
                return (
                  <button key={j.id} className="mrow" onClick={() => setJobId(j.id)}>
                    <span><b>Job {j.job_number}</b><small>{custName(j.customer_id)}{j.customer_po ? ` · PO ${j.customer_po}` : ''}</small></span>
                    <em>{n} part{n === 1 ? '' : 's'}</em>
                    <span className="mchev" aria-hidden="true">›</span>
                  </button>
                )
              })}
            </div>
          )}
          {tab === 'jobs' && !openJobs.length && <div className="mempty"><Icon name="jobs" size={30} /><div>No open jobs.</div></div>}
          {tab === 'parts' && <SearchParts q={q} setQ={setQ} onPick={(pid, jid) => { setJobId(jid || null); setPartId(pid) }} custName={custName} photoCount={photoCount} />}
        </>
      )}
    </MobilePage>
  )
}

function SearchParts({ q, setQ, onPick, custName, photoCount }) {
  const { parts, lines, jobs } = useData()
  // Without a search: the parts on open jobs (newest first). With a search: any part that matches.
  const openRows = useMemo(() => {
    const open = new Map(jobs.filter(j => j.status === 'open').map(j => [j.id, j]))
    const seen = new Set()
    const out = []
    for (const l of lines) {
      const j = open.get(l.job_id)
      if (!j || seen.has(l.part_id)) continue
      seen.add(l.part_id)
      out.push({ part_id: l.part_id, job: j, finish: l.finish })
    }
    return out
  }, [lines, jobs])
  const partsById = useMemo(() => Object.fromEntries(parts.map(p => [p.id, p])), [parts])
  const searching = q.trim().length > 0
  const rows = searching
    ? parts.filter(p => matches(q, p.part_number, custName(p.customer_id))).slice(0, 80).map(p => ({ part_id: p.id, job: openRows.find(r => r.part_id === p.id)?.job, finish: p.finish }))
    : openRows
  return (
    <>
      <label className="msearch"><Icon name="search" size={17} /><input type="search" placeholder="Search part # or customer" value={q} onChange={e => setQ(e.target.value)} /></label>
      {!searching && <div className="msection">Parts on open jobs</div>}
      {rows.length > 0 && (
        <div className="mlist">
          {rows.map(r => {
            const p = partsById[r.part_id]
            if (!p) return null
            const n = photoCount(p.id)
            return (
              <button key={p.id} className="mrow" onClick={() => onPick(p.id, r.job?.id)}>
                <span><b>{p.part_number}</b><small>{custName(p.customer_id)}{r.finish || p.finish ? ` · ${r.finish || p.finish}` : ''}{r.job ? ` · Job ${r.job.job_number}` : ''}</small></span>
                <em className={n ? '' : 'none'}>{n ? `${n} photo${n === 1 ? '' : 's'}` : 'No photos'}</em>
                <span className="mchev" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
      )}
      {!rows.length && <div className="mempty"><Icon name="search" size={30} /><div>{searching ? 'No parts match.' : 'No parts on open jobs. Search to find any part.'}</div></div>}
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

  if (!part) return <div className="mob"><button className="btn secondary" onClick={onBack}>Back</button></div>
  const cust = customerById[part.customer_id]
  return (
    <MobilePage
      eyebrow={(cust ? cust.short_name || cust.name : 'No customer') + (part.finish ? ` · ${part.finish}` : '') + (job ? ` · Job ${job.job_number}` : '')}
      title={part.part_number}
      left={<button className="mback" onClick={onBack} aria-label="Back"><Icon name="back" size={20} />Back</button>}
    >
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
    </MobilePage>
  )
}
