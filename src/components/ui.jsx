import { createContext, useContext, useEffect } from 'react'

const ICONS = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  jobs: 'M9 3h6v4H9zM7 5H5v16h14V5h-2M8 12h8M8 16h5',
  customers: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  partners: 'M1 4h13v12H1zM14 8h4l3 3v5h-7M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  parts: 'M21 16V8l-9-5-9 5v8l9 5 9-5zM3.3 7L12 12l8.7-5M12 22V12',
  profit: 'M18 20V10M12 20V4M6 20v-6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  back: 'M15 18l-6-6 6-6',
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

/* UI actions shared across the app: open pop-up panels, show messages */
export const UIContext = createContext(null)
export const useUI = () => useContext(UIContext)
