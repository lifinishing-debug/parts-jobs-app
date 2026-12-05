import { partNo } from './lib/partno'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DataProvider, useData } from './lib/data'
import { matches, money0 } from './lib/format'
import { HotTag, Icon, Pill, Thumb, UIContext, useUI } from './components/ui'
import JobsPage from './components/JobsPage'
import { PartsPage, CustomersPage, VendorsPage, ProfitPage, SettingsPage } from './components/Pages'
import { JobForm, AddLinesPanel, EditLinePanel } from './components/JobPanels'
import { PartPanel, PartForm } from './components/PartPanels'
import { CustomerPanel, CustomerForm, VendorPanel, VendorForm } from './components/PeoplePanels'
import PrintPanel, { VendorPoPanel } from './components/PrintDocs'
import Board from './components/Board'
import Driver from './components/Driver'
import PhotoHelper from './components/PhotoHelper'
import MaintenancePage, { MaintenanceForm } from './components/Maintenance'
import { AuthProvider, useAuth } from './lib/auth'
import { AccountButton, FieldHome, LoginScreen, NoAccess, SetupScreen } from './components/Login'
import OfficeMobile from './components/OfficeMobile'
import './App.css'

const NAV = [
  ['calendar', 'Calendar'], ['jobs', 'Jobs'], ['customers', 'Customers'],
  ['vendors', 'Vendors'], ['parts', 'Parts'], ['profit', 'Profit'], ['maintenance', 'Maintenance'],
]

const PANELS = {
  'job-form': JobForm,
  'add-lines': AddLinesPanel,
  'edit-line': EditLinePanel,
  'maintenance-form': MaintenanceForm,
  part: PartPanel,
  'part-form': PartForm,
  customer: CustomerPanel,
  'customer-form': CustomerForm,
  vendor: VendorPanel,
  'vendor-form': VendorForm,
}

const DRIVER_UI = { toast: () => {}, openPanel: () => {}, closeTop: () => {}, showJob: () => {} }

export default function App() {
  return <AuthProvider><Gate /></AuthProvider>
}

/* A phone or foldable: touch screen, no mouse, and not bigger than a small tablet.
   (A Pixel Fold opened up is about 840 px wide and Chrome there asks for desktop sites,
   so screen width alone isn't enough.) */
function isPhoneLike() {
  const mq = q => window.matchMedia?.(q).matches
  const touchOnly = mq('(pointer: coarse)') && !mq('(any-pointer: fine)')
  const small = Math.min(window.screen?.width || 9999, window.screen?.height || 9999) <= 900
  return touchOnly && small
}

/* If the full desktop page is shown again on a phone (e.g. the Back button restores it from the
   browser's cache), send the phone to the phone version unless "Desktop site" was chosen. */
function PhoneGuard() {
  useEffect(() => {
    const check = () => {
      let preferDesktop = false
      try { preferDesktop = localStorage.getItem('preferDesktop') === '1' } catch { /* private mode */ }
      if (isPhoneLike() && !preferDesktop) window.location.replace('/m')
    }
    window.addEventListener('pageshow', check)
    return () => window.removeEventListener('pageshow', check)
  }, [])
  return null
}

/* Nothing shows until you're signed in. Office: everything. Driver/photos accounts: those two pages. */
function Gate() {
  const { ready, session, profile, setupNeeded } = useAuth()
  const path = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : ''
  if (!ready) return <div className="authpage"><div className="loading">Loading…</div></div>
  if (!session) return setupNeeded ? <SetupScreen /> : <LoginScreen />
  if (!profile || !profile.active) return <NoAccess />
  // Driver-only accounts: always the driver page
  if (profile.role === 'driver' && path !== '/driver') { window.location.replace('/driver'); return null }
  if (path === '/driver') return <DataProvider><UIContext.Provider value={DRIVER_UI}><Driver /></UIContext.Provider></DataProvider>
  if (path === '/photos') return <DataProvider><UIContext.Provider value={DRIVER_UI}><PhotoHelper /></UIContext.Provider></DataProvider>
  if (profile.role !== 'office') return <FieldHome />
  // Office on a phone: the phone version (/m). "Desktop site" there remembers the choice on that phone.
  const params = new URLSearchParams(window.location.search)
  if (params.get('desktop') === '1') { try { localStorage.setItem('preferDesktop', '1') } catch { /* private mode */ } }
  if (path === '/m') { try { localStorage.removeItem('preferDesktop') } catch { /* private mode */ } return <DataProvider><UIContext.Provider value={DRIVER_UI}><OfficeMobile /></UIContext.Provider></DataProvider> }
  let preferDesktop = false
  try { preferDesktop = localStorage.getItem('preferDesktop') === '1' } catch { /* private mode */ }
  if (isPhoneLike() && !preferDesktop && path === '') { window.location.replace('/m'); return null }
  return <DataProvider><PhoneGuard /><Shell /></DataProvider>
}

function Shell() {
  const data = useData()
  const [page, setPage] = useState('calendar')
  const [jobId, setJobId] = useState(null)
  const [jobFilter, setJobFilter] = useState('open')
  const [panels, setPanels] = useState([])
  const [toastMsg, setToastMsg] = useState(null)
  const [newMenu, setNewMenu] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  // Left menu can be hidden on a big screen for more room; remembered on this computer
  const [navHidden, setNavHidden] = useState(() => { try { return localStorage.getItem('navHidden') === '1' } catch { return false } })
  const toggleNav = () => {
    if (window.matchMedia('(max-width:1100px)').matches) { setNavOpen(true); return }
    setNavHidden(h => { try { localStorage.setItem('navHidden', h ? '0' : '1') } catch { /* private mode */ } return !h })
  }
  const toastTimer = useRef(null)

  const toast = useCallback((text, kind = 'ok') => {
    clearTimeout(toastTimer.current)
    setToastMsg({ text, kind })
    toastTimer.current = setTimeout(() => setToastMsg(null), kind === 'error' ? 6000 : 2600)
  }, [])
  const openPanel = useCallback(p => setPanels(ps => [...ps, { ...p, uid: Math.random() }]), [])
  const closeTop = useCallback(() => setPanels(ps => ps.slice(0, -1)), [])
  const showJob = useCallback(id => {
    const j = data.jobById[id]
    setPanels([])
    setPage('jobs')
    if (j && jobFilter !== 'all' && j.status !== jobFilter) setJobFilter('all')
    setJobId(id)
  }, [data.jobById, jobFilter])

  const ui = useMemo(() => ({ toast, openPanel, closeTop, showJob }), [toast, openPanel, closeTop, showJob])
  const go = k => { setPage(k); setNavOpen(false) }

  return (
    <UIContext.Provider value={ui}>
      <div className={'app' + (navOpen ? ' navopen' : '') + (navHidden ? ' navhidden' : '')}>
        <aside className="nav">
          <div className="brand">
            <div className="logo">LIF</div>
            <div><b>Parts &amp; Jobs</b><small>Long Island Finishing</small></div>
          </div>
          <div className="newwrap">
            <button className="newbtn" onClick={() => setNewMenu(!newMenu)}><Icon name="plus" /> New</button>
            {newMenu && (
              <div className="newmenu" onMouseLeave={() => setNewMenu(false)}>
                {[['Job', 'job-form'], ['Part', 'part-form'], ['Customer', 'customer-form'], ['Vendor', 'vendor-form']].map(([l, t]) => (
                  <div key={t} onClick={() => { setNewMenu(false); setNavOpen(false); openPanel({ type: t }) }}>{l}</div>
                ))}
              </div>
            )}
          </div>
          {NAV.map(([k, label]) => (
            <div key={k} className={'navitem' + (page === k ? ' active' : '')} onClick={() => go(k)}>
              <Icon name={k} /> {label}
            </div>
          ))}
          <div className={'navitem navsettings' + (page === 'settings' ? ' active' : '')} onClick={() => go('settings')}><Icon name="settings" /> Settings</div>
          <div className="navfoot"><AccountButton here="office" /></div>
        </aside>
        <div className="navscrim" onClick={() => setNavOpen(false)} />

        <header className="top">
          <button className="iconbtn menubtn" onClick={toggleNav} aria-label={navHidden ? 'Show menu' : 'Hide menu'} title={navHidden ? 'Show menu' : 'Hide menu'}><Icon name="menu" /></button>
          <span className="company">Long Island Finishing</span>
          <GlobalSearch />
        </header>

        <main className="main">
          {!data.loaded && <div className="loading">Loading…</div>}
          {data.error && (
            <div className="card errorcard">
              <b>Couldn’t load data from the database.</b> {data.error.message}
              <button className="btn secondary" style={{ marginLeft: 12 }} onClick={data.reload}>Try again</button>
            </div>
          )}
          {data.loaded && !data.error && (
            <>
              {page === 'calendar' && <Board />}
              {page === 'jobs' && <JobsPage selectedId={jobId} setSelectedId={setJobId} filter={jobFilter} setFilter={setJobFilter} />}
              {page === 'customers' && <CustomersPage />}
              {page === 'vendors' && <VendorsPage />}
              {page === 'parts' && <PartsPage />}
              {page === 'profit' && <ProfitPage />}
              {page === 'maintenance' && <MaintenancePage />}
              {page === 'settings' && <SettingsPage />}
            </>
          )}
        </main>
      </div>

      {data.loaded && panels.map((p, i) => {
        if (p.type === 'print') return <PrintPanel key={p.uid} jobId={p.jobId} sheet={p.sheet} onClose={closeTop} />
        if (p.type === 'vendor-po') return <VendorPoPanel key={p.uid} jobId={p.jobId} vendorId={p.vendorId} poId={p.poId} onClose={closeTop} />
        const C = PANELS[p.type]
        if (!C) return null
        const { type, uid, ...props } = p // eslint-disable-line no-unused-vars
        return <C key={uid} {...props} level={i} onClose={closeTop} />
      })}

      {toastMsg && <div className={'toast ' + toastMsg.kind}><span className="ok">{toastMsg.kind === 'error' ? '!' : '✓'}</span>{toastMsg.text}</div>}
    </UIContext.Provider>
  )
}

/* Search across jobs, parts, customers and vendors from anywhere */
function GlobalSearch() {
  const { jobs, parts, customers, vendors, customerById, lines, partById, mainPhotoByPart, hotJobs } = useData()
  const { openPanel, showJob } = useUI()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => {
    const onDoc = e => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const term = q.trim()
  const res = term ? {
    parts: parts.filter(p => matches(term, p.part_number, p.rev, p.finish)).slice(0, 8),
    jobs: jobs.filter(j => matches(term, j.job_number, j.customer_po, customerById[j.customer_id]?.name,
      lines.filter(l => l.job_id === j.id).map(l => partById[l.part_id]?.part_number).join(' '))).slice(0, 8),
    customers: customers.filter(c => matches(term, c.name)).slice(0, 5),
    vendors: vendors.filter(v => matches(term, v.name)).slice(0, 5),
  } : null
  const count = res ? res.parts.length + res.jobs.length + res.customers.length + res.vendors.length : 0
  const pick = fn => { fn(); setOpen(false); setQ('') }

  return (
    <div className="searchwrap" ref={boxRef}>
      <div className="search"><Icon name="search" size={16} />
        <input placeholder="Search part #, job #, PO, customer, vendor" value={q}
          onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
          onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); e.target.blur() } }} />
      </div>
      {open && res && (
        <div className="searchres">
          {!count && <div className="sr-empty">Nothing matches “{term}”.</div>}
          {res.parts.length > 0 && <div className="sr-h">Parts</div>}
          {res.parts.map(p => (
            <div key={p.id} className="sr" onClick={() => pick(() => openPanel({ type: 'part', id: p.id }))}>
              <Thumb photo={mainPhotoByPart[p.id]} size={30} /><b>{partNo(p)}</b> <span className="muted">{[p.finish, customerById[p.customer_id]?.name].filter(Boolean).join(' · ')}</span>
            </div>
          ))}
          {res.jobs.length > 0 && <div className="sr-h">Jobs</div>}
          {res.jobs.map(j => (
            <div key={j.id} className="sr" onClick={() => pick(() => showJob(j.id))}>
              <b>Job {j.job_number}</b> <span className="muted">PO {j.customer_po || 'none'} · {customerById[j.customer_id]?.name || 'No customer'} · {money0(j.customer_total)}</span> <Pill status={j.status} /> {hotJobs.has(j.id) && j.status === 'open' && <HotTag />}
            </div>
          ))}
          {res.customers.length > 0 && <div className="sr-h">Customers</div>}
          {res.customers.map(c => <div key={c.id} className="sr" onClick={() => pick(() => openPanel({ type: 'customer', id: c.id }))}><b>{c.name}</b></div>)}
          {res.vendors.length > 0 && <div className="sr-h">Vendors</div>}
          {res.vendors.map(v => <div key={v.id} className="sr" onClick={() => pick(() => openPanel({ type: 'vendor', id: v.id }))}><b>{v.name}</b></div>)}
        </div>
      )}
    </div>
  )
}

