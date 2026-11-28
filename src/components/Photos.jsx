import { useCallback, useEffect, useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { dateFmt } from '../lib/format'
import { Icon, useUI } from './ui'

/*
  Photos for a part (partId) or for a job (jobId).
  On a job, the user can tag which part a photo shows, so it also appears in that part's history.
  On a tablet, "Take photo" opens the camera directly.
*/
export default function Photos({ partId, jobId, jobPartIds = [], onCount }) {
  const { partById, jobById } = useData()
  const { toast } = useUI()
  const [photos, setPhotos] = useState([])
  const [busy, setBusy] = useState(false)
  const [tagPart, setTagPart] = useState('')
  const [viewing, setViewing] = useState(null)
  const fileRef = useRef(null)
  const camRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const rows = await api.listPhotos({ partId, jobId })
      setPhotos(rows)
      onCount?.(rows.length)
    } catch (e) { toast('Could not load photos: ' + e.message, 'error') }
  }, [partId, jobId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  const upload = async e => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    setBusy(true)
    try {
      for (const f of files) {
        await api.uploadPhoto(f, { partId: partId || tagPart || null, jobId: jobId || null })
      }
      toast(files.length === 1 ? 'Photo added' : `${files.length} photos added`)
      load()
    } catch (err) { toast('Upload failed: ' + err.message, 'error') }
    setBusy(false)
  }

  const remove = async p => {
    if (!confirm('Delete this photo? The image file is removed too.')) return
    try {
      await api.deletePhoto(p)
      setViewing(null)
      toast('Photo deleted')
      load()
    } catch (err) { toast('Could not delete photo: ' + err.message, 'error') }
  }

  const caption = p => {
    const bits = []
    if (!partId && p.part_id) bits.push(partById[p.part_id]?.part_number)
    if (!jobId && p.job_id) bits.push('Job ' + (jobById[p.job_id]?.job_number || ''))
    bits.push(dateFmt(p.created_at))
    return bits.filter(Boolean).join(' · ')
  }

  return (
    <div>
      <div className="phototools">
        {jobId && !partId && jobPartIds.length > 0 && (
          <select value={tagPart} onChange={e => setTagPart(e.target.value)} title="Which part does the photo show?">
            <option value="">Photo of: whole job</option>
            {jobPartIds.map(id => <option key={id} value={id}>Photo of: {partById[id]?.part_number}</option>)}
          </select>
        )}
        <button className="btn secondary" disabled={busy} onClick={() => camRef.current?.click()}><Icon name="camera" size={16} /> Take photo</button>
        <button className="btn secondary" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="plus" size={16} /> Upload</button>
        {busy && <span className="muted">Uploading…</span>}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={upload} />
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={upload} />
      </div>
      <div className="photos">
        {photos.map(p => (
          <button className="photo" key={p.id} onClick={() => setViewing(p)}>
            <img src={p.storage_path} alt="" loading="lazy" />
            <span>{caption(p)}</span>
          </button>
        ))}
        {!photos.length && <div className="muted" style={{ padding: '8px 0' }}>No photos yet.</div>}
      </div>
      {viewing && (
        <div className="lightbox" onClick={() => setViewing(null)}>
          <img src={viewing.storage_path} alt="" onClick={e => e.stopPropagation()} />
          <div className="lbbar" onClick={e => e.stopPropagation()}>
            <span>{caption(viewing)}</span>
            <a className="btn secondary" href={viewing.storage_path} target="_blank" rel="noreferrer">Open full size</a>
            <button className="btn danger" onClick={() => remove(viewing)}><Icon name="trash" size={16} /> Delete</button>
            <button className="btn secondary" onClick={() => setViewing(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
