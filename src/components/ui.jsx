import { createPortal } from 'react-dom'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { api, useData } from '../lib/data'

const ICONS = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  maintenance: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  jobs: 'M9 3h6v4H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5',
  customers: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  vendors: 'M1 4h13v12H1zM14 8h4l3 3v5h-7M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.4 1.4 1.4 2.8 2.5 2.8z',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
  parts: 'M21 16V8l-9-5-9 5v8l9 5 9-5zM3.3 7L12 12l8.7-5M12 22V12',
  profit: 'M18 20V10M12 20V4M6 20v-6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  pin: 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  look: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.35-4.35',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  back: 'M15 18l-6-6 6-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  repeat: 'M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22zM7.5 11.5h.01M10.5 7.5h.01M15.5 7.5h.01M18 11.5h.01',
  notes: 'M4 6h16M4 12h16M4 18h10',
}

export const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
)

export const Pill = ({ status }) => <span className={'pill ' + status}>{status}</span>

export function Drawer({ title, subtitle, onClose, children, footer, wide, level = 0 }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay" style={{ zIndex: 30 + level * 2 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={'drawer' + (wide ? ' wide' : '')} style={{ marginRight: Math.min(level, 3) * 0 }}>
        <div className="dh">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{title}</h3>
            {subtitle && <div className="dsub">{subtitle}</div>}
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="dbody">{children}</div>
        {footer && <div className="df">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, required, full, children, hint }) {
  return (
    <div className={'field' + (full ? ' full' : '')}>
      <label>{label} {required && <span className="req">*</span>}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

export const Stat = ({ k, v, color, s }) => (
  <div className="stat">
    <div className="k">{k}</div>
    <div className="v" style={color ? { color } : undefined}>{v}</div>
    {s && <div className="s">{s}</div>}
  </div>
)

export const Empty = ({ children }) => <div className="emptyrow">{children}</div>

export const HotTag = () => <span className="hottag"><Icon name="flame" size={12} /> HOT</span>
export const IssueTag = () => <span className="issuetag">ISSUE</span>

/* Small square photo of a part (its main photo), or a blank box */
export function Thumb({ photo, size = 36, onClick }) {
  return photo
    ? <img className="thumb" src={photo.thumb_path || photo.storage_path} alt="" loading="lazy" style={{ width: size, height: size }} onClick={onClick} />
    : <span className="thumb none" style={{ width: size, height: size }}><Icon name="camera" size={Math.round(size / 2.4)} /></span>
}

/* Finish picker: always shows the whole list when opened, narrows as you type, can add a new finish to the list */
export function FinishInput({ value, onChange, options, placeholder = 'Choose or type a finish', onAdd = n => api.addFinish(n), listName = 'finishes' }) {
  const { reload } = useData()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const off = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [])
  const q = (value || '').trim().toLowerCase()
  const list = typed && q ? options.filter(o => o.toLowerCase().includes(q)) : options
  const isNew = q && !options.some(o => o.toLowerCase() === q)
  return (
    <div className="combo" ref={ref}>
      <input value={value || ''} placeholder={placeholder}
        onFocus={() => { setOpen(true); setTyped(false) }}
        onChange={e => { onChange(e.target.value); setTyped(true); setOpen(true) }}
        onKeyDown={e => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') setOpen(false) }} />
      <button type="button" className="combobtn" tabIndex={-1} onMouseDown={e => { e.preventDefault(); setTyped(false); setOpen(o => !o) }}><Icon name="back" size={14} /></button>
      {open && (list.length > 0 || isNew) && (
        <div className="combolist">
          {list.map(o => (
            <div key={o} className={'comboitem' + (o.toLowerCase() === q ? ' on' : '')} onMouseDown={e => { e.preventDefault(); onChange(o); setOpen(false) }}>{o}</div>
          ))}
          {isNew && <div className="comboitem new" onMouseDown={async e => { e.preventDefault(); setOpen(false); try { await onAdd(value); await reload() } catch { /* already in list */ } }}>+ Add “{value.trim()}” to the {listName} list</div>}
        </div>
      )}
    </div>
  )
}

/* Each / Lot switch with the price box next to it */
export function PriceInput({ type, onType, value, onValue, groupLabel }) {
  return (
    <div className="priceinput">
      <select value={type} onChange={e => onType(e.target.value)}>
        <option value="each">Each</option>
        <option value="lot">Lot</option>
        {groupLabel && <option value="group" disabled>{groupLabel}</option>}
      </select>
      {type === 'group'
        ? <div className="ro">{groupLabel}</div>
        : <input type="number" step="0.001" inputMode="decimal" value={value} onChange={e => onValue(e.target.value)} placeholder={type === 'lot' ? 'Lot total' : '0.00'} />}
    </div>
  )
}

export const addressLines = r => [r?.address, [r?.city, r?.state].filter(Boolean).join(', ') + (r?.zip ? ' ' + r.zip : '')].filter(x => x && x.trim())

/* UI actions shared across the app: open pop-up panels, show messages */
export const UIContext = createContext(null)
export const useUI = () => useContext(UIContext)

/* "? Help" button that opens instructions for the screen it sits on */
export function HelpButton({ title = 'Help', children, round = false }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {round
        ? <button className="mround help" onClick={() => setOpen(true)} aria-label="Help">?</button>
        : <button className="btn secondary helpbtn" onClick={() => setOpen(true)} aria-label="Help">? Help</button>}
      {open && createPortal(
        <div className="overlay center" style={{ zIndex: 90 }} onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div className="modal" role="dialog" aria-label={title}>
            <h3>{title}</h3>
            <div className="helptext">{children}</div>
            <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 14 }} onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      , document.body)}
    </>
  )
}

/* Simple yes/no box */
export function Confirm({ title, text, yes = 'OK', danger, onYes, onNo }) {
  return (
    <div className="overlay center" style={{ zIndex: 95 }} onMouseDown={e => { if (e.target === e.currentTarget) onNo() }}>
      <div className="modal" role="alertdialog" aria-label={title}>
        <h3>{title}</h3>
        {text && <p className="muted" style={{ marginTop: 0 }}>{text}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn secondary" onClick={onNo}>Cancel</button>
          <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={onYes}>{yes}</button>
        </div>
      </div>
    </div>
  )
}

/* Vendor choices for a dropdown: calendar vendors first, then the rest under a divider */
export function VendorOptions({ vendors, short }) {
  const label = v => (short ? v.short_name || v.name : v.name)
  const fav = vendors.filter(v => v.starred), rest = vendors.filter(v => !v.starred)
  if (!fav.length || !rest.length) return vendors.map(v => <option key={v.id} value={v.id}>{label(v)}</option>)
  return (
    <>
      <optgroup label="Calendar vendors">{fav.map(v => <option key={v.id} value={v.id}>{label(v)}</option>)}</optgroup>
      <optgroup label="All other vendors">{rest.map(v => <option key={v.id} value={v.id}>{label(v)}</option>)}</optgroup>
    </>
  )
}
