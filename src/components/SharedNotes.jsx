import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, useData } from '../lib/data'
import { Icon } from './ui'
import { Tab } from './Mobile'

const when = iso => {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
const seenKey = 'notesSeen'
const seenTextKey = 'notesSeenText'
const store = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } } }

// Line-by-line changes between what I last saw and now: [{ kind: 'same'|'added'|'removed', text }]
export function diffLines(before, after) {
  const a = (before || '').split('\n'), b = (after || '').split('\n')
  const n = a.length, m = b.length
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++ }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ kind: 'removed', text: a[i++] })
    else out.push({ kind: 'added', text: b[j++] })
  }
  while (i < n) out.push({ kind: 'removed', text: a[i++] })
  while (j < m) out.push({ kind: 'added', text: b[j++] })
  return out.filter(x => !(x.kind !== 'same' && !x.text.trim())) // ignore blank-line changes
}

/*
  One notes pad shared by the office and the driver. Either side can write;
  it saves as you type and the other side sees it within a moment.
*/
export default function SharedNotes({ who, className = '', tab = false }) {
  const { settings } = useData()
  const [open, setOpen] = useState(false)
  const serverAt = settings.shared_notes_at || ''
  const [seen, setSeen] = useState(() => store.get(seenKey + who) || '')
  const [before, setBefore] = useState(null) // what I'd last seen, for showing the changes
  const [popFor, setPopFor] = useState('')   // pop-up dismissed for this change
  // New since I last looked, and written by the other side
  const unread = !!(serverAt && serverAt > seen && settings.shared_notes_by && settings.shared_notes_by !== who)
  const markSeen = () => { setSeen(serverAt); store.set(seenKey + who, serverAt); store.set(seenTextKey + who, settings.shared_notes || '') }
  // Remember the text as of the first visit, so later changes can be shown
  useEffect(() => { if (serverAt && store.get(seenTextKey + who) == null && !unread) store.set(seenTextKey + who, settings.shared_notes || '') }, [serverAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const openNotes = () => { setBefore(unread ? store.get(seenTextKey + who) : null); setOpen(true); setPopFor(serverAt); markSeen() }
  const chg = unread ? diffLines(store.get(seenTextKey + who) ?? '', settings.shared_notes || '') : []
  const firstNew = chg.find(x => x.kind === 'added') || chg.find(x => x.kind === 'removed')

  return (
    <>
      {tab
        ? <Tab icon="notes" label={unread ? 'New note' : 'Notes'} on={open} dot={unread} onClick={openNotes} />
        : <button className={'btn secondary small notesbtn ' + (unread ? 'notesnew ' : '') + className} onClick={openNotes} aria-label={unread ? 'New note' : 'Notes'}>
          <Icon name="notes" size={15} /> {unread ? 'New note' : 'Notes'}{unread && <i className="notesdot" aria-hidden="true" />}
        </button>}
      {unread && !open && popFor !== serverAt && createPortal(
        <div className="notespop" role="status">
          <div className="notespoptop"><Icon name="notes" size={18} /><b>{settings.shared_notes_by} changed the notes</b><span className="muted small">{when(serverAt)}</span>
            <button className="notespopx" aria-label="Dismiss" onClick={() => setPopFor(serverAt)}>✕</button></div>
          {firstNew && <div className={'notespopline ' + firstNew.kind}>{firstNew.kind === 'removed' ? 'Removed: ' : ''}{firstNew.text.slice(0, 120)}</div>}
          <button className="btn primary small" onClick={openNotes}>Open notes</button>
        </div>, document.body)}
      {open && createPortal(<NotesWindow who={who} before={before} onClose={() => { markSeen(); setOpen(false) }} />, document.body)}
    </>
  )
}

function NotesWindow({ who, before, onClose }) {
  const phone = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 700px)').matches
  const { settings, reload } = useData()
  const server = settings.shared_notes || ''
  const [text, setText] = useState(server)
  const [state, setState] = useState('saved') // saved | typing | saving | error
  const [theirs, setTheirs] = useState(null)  // the other side changed it while I had unsaved typing
  const timer = useRef(null)
  const lastSent = useRef(server)
  const changes = before != null ? diffLines(before, server) : []
  const [showChanges, setShowChanges] = useState(changes.some(x => x.kind !== 'same'))

  // Someone else saved: take it, unless I'm in the middle of typing
  useEffect(() => {
    if (server === lastSent.current) return
    if (state === 'typing' || state === 'saving') setTheirs(server)
    else { setText(server); lastSent.current = server }
  }, [server]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async v => {
    setState('saving')
    try { lastSent.current = v; await api.saveNotes(v, who); setState('saved'); reload() } catch { setState('error') }
  }
  const change = v => {
    setText(v); setState('typing')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(v), 800)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const close = async () => {
    if (state === 'typing') { clearTimeout(timer.current); await save(text) }
    onClose()
  }

  return (
    <div className="overlay center notesoverlay" style={{ zIndex: 92 }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
      <div className="modal notesmodal" role="dialog" aria-label="Shared notes">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h3 style={{ margin: 0, flex: 1 }}>Notes</h3>
          <span className="muted small notessub">Shared by the office and the driver</span>
          <button className="notesdonetop" onClick={close}>Done</button>
        </div>
        {theirs != null && (
          <div className="notesconflict">
            The {who === 'Office' ? 'driver' : 'office'} just changed these notes.
            <button className="btn secondary small" onClick={() => { clearTimeout(timer.current); setText(theirs); lastSent.current = theirs; setTheirs(null); setState('saved') }}>Show theirs</button>
            <button className="btn ghost small" onClick={() => { setTheirs(null); save(text) }}>Keep mine</button>
          </div>
        )}
        {showChanges && (
          <div className="noteschanges">
            <div className="noteschghead"><b>What changed since you last looked</b><button className="btn ghost small" onClick={() => setShowChanges(false)}>Got it</button></div>
            {changes.every(x => x.kind === 'removed' || !x.text.trim()) && !server.trim() && <div className="muted small">The notes were cleared.</div>}
            <div className="noteschglist">{changes.map((x, k) => x.kind === 'same'
              ? (x.text.trim() ? <div key={k} className="nchg same">{x.text}</div> : null)
              : <div key={k} className={'nchg ' + x.kind}><span className="nchgtag">{x.kind === 'added' ? 'New' : 'Removed'}</span>{x.text}</div>)}</div>
          </div>
        )}
        <textarea className="notesarea" value={text} onChange={e => change(e.target.value)} placeholder="Anything the office and the driver need to know…" autoFocus={!phone} />
        <div className="notesfoot">
          <span className={'muted small' + (state === 'error' ? ' noteserr' : '')}>
            {state === 'typing' || state === 'saving' ? 'Saving…' : state === 'error' ? 'Could not save. Check the connection.' : settings.shared_notes_at ? `Saved · last change by ${settings.shared_notes_by || 'someone'} at ${when(settings.shared_notes_at)}` : 'Saved'}
          </span>
          <div className="spacer" />
          <button className="btn primary" onClick={close}>Done</button>
        </div>
      </div>
    </div>
  )
}

/* Small dot that shows the page is getting live updates */
export function LiveDot() {
  const { live } = useData()
  const label = live === 'live' ? 'Live: changes from others show up right away' : live === 'off' ? 'Live updates paused: refreshing every minute' : 'Connecting for live updates…'
  return <span className={'livedot ' + live} title={label} aria-label={label}><i />{live === 'live' ? 'Live' : live === 'off' ? 'Offline' : '…'}</span>
}
