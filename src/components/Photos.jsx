import { useRef, useState } from 'react'
import { api, useData } from '../lib/data'
import { dateFmt } from '../lib/format'
import { Icon, useUI } from './ui'

/*
  Photos for a part. Each photo can have a caption ("mask these holes").
  The main photo is the part's thumbnail everywhere. On a tablet, "Take photo" opens the camera.
*/
export default function Photos({ partId }) {
  const { photos: all, mainPhotoByPart, reload } = useData()
  const { toast } = useUI()
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState(null)
  const [caption, setCaption] = useState('')
  const fileRef = useRef(null)
  const camRef = useRef(null)
  const photos = all.filter(p => p.part_id === partId)
  const main = mainPhotoByPart[partId]

  const upload = async e => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    setBusy(true)
    try {
      for (const f of files) await api.uploadPhoto(f, partId)
      await reload()
      toast(files.length === 1 ? 'Photo added' : `${files.length} photos added`)
    } catch (err) { toast('Upload failed: ' + err.message, 'error') }
    setBusy(false)
  }

  const open = p => { setViewing(p); setCaption(p.caption || '') }
  const run = async (fn, msg) => {
    try { await fn(); await reload(); if (msg) toast(msg) }
    catch (err) { toast('Something went wrong: ' + err.message, 'error') }
  }
  const remove = p => {
    if (!confirm('Delete this photo? The image file is removed too.')) return
    setViewing(null)
    run(() => api.deletePhoto(p), 'Photo deleted')
  }

  return (
    <div>
      <div className="phototools">
        <button className="btn secondary" disabled={busy} onClick={() => camRef.current?.click()}><Icon name="camera" size={16} /> Take photo</button>
        <button className="btn secondary" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="plus" size={16} /> Upload</button>
        {busy && <span className="muted">Shrinking and uploading…</span>}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={upload} />
        <input ref={fileRef} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={upload} />
      </div>
      <div className="photos">
        {photos.map(p => (
          <button className={'photo' + (main?.id === p.id ? ' main' : '')} key={p.id} onClick={() => open(p)}>
            <img src={p.thumb_path || p.storage_path} alt={p.caption || ''} loading="lazy" />
            {main?.id === p.id && <em className="mainbadge"><Icon name="star" size={11} /> Main</em>}
            <span>{p.caption || dateFmt(p.created_at)}</span>
          </button>
        ))}
        {!photos.length && <div className="muted" style={{ padding: '8px 0' }}>No photos yet. The first photo you add becomes the part’s thumbnail.</div>}
      </div>
      {viewing && (
        <div className="lightbox" onClick={() => setViewing(null)}>
          <img src={viewing.storage_path} alt="" onClick={e => e.stopPropagation()} />
          <div className="lbbar" onClick={e => e.stopPropagation()}>
            <input className="lbcaption" value={caption} onChange={e => setCaption(e.target.value)} placeholder="Add a caption, e.g. mask these holes" />
            <button className="btn primary" onClick={() => run(() => api.updatePhoto(viewing.id, { caption }), 'Caption saved')}>Save caption</button>
            {main?.id !== viewing.id && <button className="btn secondary" onClick={() => run(() => api.setMainPhoto(partId, viewing.id), 'Main photo set')}><Icon name="star" size={16} /> Make main photo</button>}
            <a className="btn secondary" href={viewing.storage_path} target="_blank" rel="noreferrer">Full size</a>
            <button className="btn danger" onClick={() => remove(viewing)}><Icon name="trash" size={16} /> Delete</button>
            <button className="btn secondary" onClick={() => setViewing(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
