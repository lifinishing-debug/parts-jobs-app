import { useEffect, useRef, useState } from 'react'
import { Icon } from './ui'

/*
  Phone page frame in a native-app style: a big title that shrinks into a slim
  bar as you scroll, light gray background, and a tab bar at the bottom.
*/
export function MobilePage({ eyebrow, title, left, right, tabs, children }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 44)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  // Grey page behind the phone pages, also in the overscroll area
  useEffect(() => {
    document.documentElement.classList.add('mobroot')
    return () => document.documentElement.classList.remove('mobroot')
  }, [])
  return (
    <div className={'mob' + (tabs ? ' hastabs' : '')}>
      <header className={'mbar' + (scrolled ? ' scrolled' : '')}>
        <div className="mbarside">{left}</div>
        <b className="mbartitle">{title}</b>
        <div className="mbarside right">{right}</div>
      </header>
      <div className="mbig">
        {eyebrow && <div className="meyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
      </div>
      <main className="mbody">{children}</main>
      {tabs && <nav className="mtabs">{tabs}</nav>}
    </div>
  )
}

/* One button in the bottom tab bar */
export function Tab({ icon, label, on, dot, onClick }) {
  return (
    <button className={'mtab' + (on ? ' on' : '')} onClick={onClick} aria-current={on ? 'page' : undefined}>
      <span className="mtabicon"><Icon name={icon} size={22} />{dot && <i className="mtabdot" aria-hidden="true" />}</span>
      <span>{label}</span>
    </button>
  )
}

/* Sheet that slides up from the bottom; drag the handle (or the top of it) down to close */
export function Sheet({ onClose, label, title, extra, children }) {
  const ref = useRef(null)
  const drag = useRef(null)
  const [dy, setDy] = useState(0)
  const [closing, setClosing] = useState(false)
  const close = () => { setClosing(true); setTimeout(onClose, 180) }

  const start = e => {
    const el = ref.current
    // Only start a drag-to-close when the sheet is scrolled to the top
    if (el && el.scrollTop > 0) return
    drag.current = { y: e.touches[0].clientY, moved: 0 }
  }
  const move = e => {
    if (!drag.current) return
    const d = e.touches[0].clientY - drag.current.y
    drag.current.moved = d
    if (d > 0) setDy(d)
  }
  const end = () => {
    if (!drag.current) return
    const d = drag.current.moved
    drag.current = null
    if (d > 90) close()
    else setDy(0)
  }

  return (
    <div className={'msheetwrap' + (closing ? ' closing' : '')} onClick={close}>
      <div ref={ref} className="msheet" role="dialog" aria-label={label} onClick={e => e.stopPropagation()}
        style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
        onTouchStart={start} onTouchMove={move} onTouchEnd={end}>
        <div className="mhandle" aria-hidden="true" />
        <div className="msheethead">
          <b>{title}</b>{extra}
          <div className="spacer" />
          <button className="mround" onClick={close} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
