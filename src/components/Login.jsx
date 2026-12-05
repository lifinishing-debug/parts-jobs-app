import { useEffect, useState } from 'react'
import { cleanName, useAuth, userAdmin } from '../lib/auth'
import { Icon } from './ui'

const ROLE_LABEL = { office: 'Office: everything', field: 'Driver and photos pages', driver: 'Driver page only' }

function AuthFrame({ title, sub, children }) {
  return (
    <div className="authpage">
      <div className="authcard">
        <div className="authbrand"><div className="logo">LIF</div><div><b>Parts &amp; Jobs</b><small>Long Island Finishing</small></div></div>
        <h1>{title}</h1>
        {sub && <p className="authsub">{sub}</p>}
        {children}
      </div>
    </div>
  )
}

function PasswordInput({ value, onChange, autoComplete, placeholder, id }) {
  const [show, setShow] = useState(false)
  return (
    <div className="pwwrap">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} />
      <button type="button" className="pwshow" onClick={() => setShow(s => !s)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  )
}

export function LoginScreen() {
  const { signIn } = useAuth()
  const [name, setName] = useState(() => { try { return localStorage.getItem('lastName') || '' } catch { return '' } })
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async e => {
    e.preventDefault()
    if (!name.trim() || !pw) { setErr('Enter your name and password.'); return }
    setBusy(true); setErr('')
    try { await signIn(name, pw); try { localStorage.setItem('lastName', name.trim()) } catch { /* private mode */ } } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <AuthFrame title="Sign in">
      <form onSubmit={submit} className="authform">
        <label htmlFor="li-name">Name</label>
        <input id="li-name" value={name} onChange={e => setName(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={!name} />
        <label htmlFor="li-pw">Password</label>
        <PasswordInput id="li-pw" value={pw} onChange={setPw} autoComplete="current-password" />
        {err && <div className="autherr" role="alert">{err}</div>}
        <button className="btn primary authbtn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="authhint">Forgot your password? Ask the office to set a new one.</p>
      </form>
    </AuthFrame>
  )
}

export function SetupScreen() {
  const { signIn, setupDone, setupNeeded } = useAuth()
  const recovery = setupNeeded === 'recovery'
  const [display, setDisplay] = useState('')
  const [login, setLogin] = useState('')
  const [touched, setTouched] = useState(false)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const autoLogin = cleanName(display.split(' ')[0])
  const loginName = touched ? login : autoLogin
  const submit = async e => {
    e.preventDefault()
    if (!display.trim()) return setErr('Enter your name.')
    if (cleanName(loginName).length < 2) return setErr('Sign-in name needs at least 2 letters.')
    if (pw.length < 8) return setErr('Password must be at least 8 characters.')
    if (pw !== pw2) return setErr('The two passwords don’t match.')
    setBusy(true); setErr('')
    try {
      await userAdmin('setup', { display_name: display.trim(), username: cleanName(loginName), password: pw })
      try { localStorage.setItem('lastName', cleanName(loginName)) } catch { /* private mode */ }
      setupDone()
      await signIn(loginName, pw)
    } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <AuthFrame title={recovery ? 'Account recovery' : 'First-time setup'}
      sub={recovery
        ? 'The recovery switch is on. Create a new office account here, then use Settings → Users to set new passwords for everyone else. This screen closes once the account is made.'
        : 'No accounts exist yet. Create the first office account (it can see and change everything). You’ll add the others from Settings.'}>
      <form onSubmit={submit} className="authform">
        <label htmlFor="su-name">Your name</label>
        <input id="su-name" value={display} onChange={e => setDisplay(e.target.value)} placeholder="e.g. Dan Smith" autoFocus />
        <label htmlFor="su-login">Sign-in name <small>(what you type to sign in)</small></label>
        <input id="su-login" value={loginName} onChange={e => { setTouched(true); setLogin(e.target.value) }} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <label htmlFor="su-pw">Password <small>(at least 8 characters)</small></label>
        <PasswordInput id="su-pw" value={pw} onChange={setPw} autoComplete="new-password" />
        <label htmlFor="su-pw2">Password again</label>
        <PasswordInput id="su-pw2" value={pw2} onChange={setPw2} autoComplete="new-password" />
        {err && <div className="autherr" role="alert">{err}</div>}
        <button className="btn primary authbtn" disabled={busy}>{busy ? 'Creating…' : 'Create account and sign in'}</button>
      </form>
    </AuthFrame>
  )
}

export function NoAccess() {
  const { profile, signOut } = useAuth()
  return (
    <AuthFrame title={profile && !profile.active ? 'This account is turned off' : 'No access yet'} sub="Ask the office to check your account.">
      <button className="btn secondary authbtn" onClick={signOut}>Sign out</button>
    </AuthFrame>
  )
}

/* Where a driver/helper account lands: pick the page */
export function FieldHome() {
  const { profile, signOut } = useAuth()
  return (
    <AuthFrame title={`Hi ${profile.display_name.split(' ')[0]}`} sub="What do you want to open?">
      <div className="authchoices">
        <a className="authchoice" href="/driver"><Icon name="vendors" size={26} /><b>Driver</b><small>Stops, parts and status</small></a>
        <a className="authchoice" href="/photos"><Icon name="camera" size={26} /><b>Photos</b><small>Add photos to parts</small></a>
      </div>
      <button className="btn secondary authbtn" onClick={signOut}>Sign out</button>
    </AuthFrame>
  )
}

/* Change my own password */
export function ChangePassword({ onClose }) {
  const { changePassword } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const save = async e => {
    e.preventDefault()
    if (pw.length < 8) return setMsg({ bad: true, text: 'Password must be at least 8 characters.' })
    if (pw !== pw2) return setMsg({ bad: true, text: 'The two passwords don’t match.' })
    setBusy(true)
    try { await changePassword(pw); setMsg({ text: 'Password changed.' }); setTimeout(onClose, 900) } catch (x) { setMsg({ bad: true, text: x.message }); setBusy(false) }
  }
  return (
    <div className="overlay center" style={{ zIndex: 95 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form className="modal authform" onSubmit={save}>
        <h3>Change my password</h3>
        <label htmlFor="cp1">New password <small>(at least 8 characters)</small></label>
        <PasswordInput id="cp1" value={pw} onChange={setPw} autoComplete="new-password" />
        <label htmlFor="cp2">New password again</label>
        <PasswordInput id="cp2" value={pw2} onChange={setPw2} autoComplete="new-password" />
        {msg && <div className={msg.bad ? 'autherr' : 'authok'}>{msg.text}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn secondary" style={{ flex: 1, justifyContent: 'center' }} onClick={onClose}>Cancel</button>
          <button className="btn primary" style={{ flex: 1, justifyContent: 'center' }} disabled={busy}>Save</button>
        </div>
      </form>
    </div>
  )
}

/* Name button with a small menu: switch page, change password, sign out. Used on every page. */
export function AccountButton({ here, compact }) {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = e => { if (!e.target.closest?.('.acctwrap')) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  if (!profile) return null
  const first = profile.display_name.split(' ')[0]
  const pages = [['office', '/?desktop=1', here === 'mobile' ? 'Desktop site' : 'Office'], ['mobile', '/m', 'Phone version'], ['driver', '/driver', 'Driver page'], ['photos', '/photos', 'Photos page']]
    .filter(([k]) => k !== here && (profile.role === 'office' || (k !== 'office' && k !== 'mobile' && !(profile.role === 'driver' && k === 'photos'))))
  return (
    <span className="acctwrap">
      <button className={'acctbtn' + (compact ? ' compact' : '')} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`Signed in as ${profile.display_name}`}>
        <span className="acctinit">{first.slice(0, 1).toUpperCase()}</span>{!compact && <span className="acctname">{first}</span>}
      </button>
      {open && (
        <div className="acctmenu" role="menu">
          <div className="acctwho"><b>{profile.display_name}</b><small>{ROLE_LABEL[profile.role]}</small></div>
          {pages.map(([k, href, label]) => <a key={k} href={href} role="menuitem">{label}</a>)}
          <button role="menuitem" onClick={() => { setOpen(false); setPwOpen(true) }}>Change my password</button>
          <button role="menuitem" className="acctout" onClick={signOut}>Sign out</button>
        </div>
      )}
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
    </span>
  )
}

/* Settings → Users (office only) */
export function UsersCard() {
  const { profile } = useAuth()
  const [users, setUsers] = useState(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [pwFor, setPwFor] = useState(null)
  const load = async () => { try { setUsers((await userAdmin('list')).users) } catch (x) { setErr(x.message) } }
  useEffect(() => { load() }, [])
  const update = async (u, patch) => {
    setErr('')
    try { await userAdmin('update', { id: u.id, ...patch }); await load() } catch (x) { setErr(x.message) }
  }
  return (
    <div className="card" style={{ maxWidth: 900, marginTop: 16 }}>
      <div className="cardhead">Users<div className="spacer" /><button className="btn primary small" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Add user</button></div>
      <div style={{ padding: '10px 20px 16px' }}>
      <p className="muted small" style={{ marginTop: 0 }}>Everyone signs in with their sign-in name and password. <b>Office</b> sees and changes everything. <b>Driver and photos</b> only opens the driver page and the photos page.</p>
      {err && <div className="autherr">{err}</div>}
      {!users && !err && <div className="muted">Loading…</div>}
      {users && (
        <table className="grid userstbl">
          <thead><tr><th>Name</th><th>Sign-in name</th><th>Can use</th><th>Status</th><th /></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className={u.active ? '' : 'off'}>
                <td><b>{u.display_name}</b>{u.id === profile.id && <span className="muted small"> (you)</span>}</td>
                <td>{u.username}</td>
                <td>
                  <select value={u.role} onChange={e => update(u, { role: e.target.value })} aria-label={`What ${u.display_name} can use`}>
                    <option value="office">Office: everything</option>
                    <option value="field">Driver and photos</option>
                    <option value="driver">Driver only</option>
                  </select>
                </td>
                <td>{u.active ? 'On' : 'Turned off'}</td>
                <td className="useracts">
                  <button className="btn secondary small" onClick={() => setPwFor(u)}>Set password</button>
                  {u.id !== profile.id && <button className="btn ghost small" onClick={() => update(u, { active: !u.active })}>{u.active ? 'Turn off' : 'Turn on'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>
      {adding && <AddUser onClose={() => setAdding(false)} onDone={load} />}
      {pwFor && <SetPassword user={pwFor} onClose={() => setPwFor(null)} />}
    </div>
  )
}

function AddUser({ onClose, onDone }) {
  const [display, setDisplay] = useState('')
  const [login, setLogin] = useState('')
  const [touched, setTouched] = useState(false)
  const [role, setRole] = useState('field')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const loginName = touched ? login : cleanName(display.split(' ')[0])
  const save = async e => {
    e.preventDefault()
    if (!display.trim()) return setErr('Enter their name.')
    if (cleanName(loginName).length < 2) return setErr('Sign-in name needs at least 2 letters.')
    if (pw.length < 8) return setErr('Password must be at least 8 characters.')
    setBusy(true); setErr('')
    try { await userAdmin('create', { display_name: display.trim(), username: cleanName(loginName), role, password: pw }); await onDone(); onClose() } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <div className="overlay center" style={{ zIndex: 95 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form className="modal authform" onSubmit={save}>
        <h3>Add user</h3>
        <label htmlFor="au-name">Name</label>
        <input id="au-name" value={display} onChange={e => setDisplay(e.target.value)} autoFocus />
        <label htmlFor="au-login">Sign-in name <small>(what they type to sign in)</small></label>
        <input id="au-login" value={loginName} onChange={e => { setTouched(true); setLogin(e.target.value) }} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <label htmlFor="au-role">Can use</label>
        <select id="au-role" value={role} onChange={e => setRole(e.target.value)}>
          <option value="field">Driver and photos pages</option>
          <option value="driver">Driver page only</option>
          <option value="office">Office: everything</option>
        </select>
        <label htmlFor="au-pw">Password <small>(at least 8 characters; give it to them, they can change it)</small></label>
        <PasswordInput id="au-pw" value={pw} onChange={setPw} autoComplete="new-password" />
        {err && <div className="autherr">{err}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn secondary" style={{ flex: 1, justifyContent: 'center' }} onClick={onClose}>Cancel</button>
          <button className="btn primary" style={{ flex: 1, justifyContent: 'center' }} disabled={busy}>{busy ? 'Adding…' : 'Add user'}</button>
        </div>
      </form>
    </div>
  )
}

function SetPassword({ user, onClose }) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const save = async e => {
    e.preventDefault()
    if (pw.length < 8) return setMsg({ bad: true, text: 'Password must be at least 8 characters.' })
    setBusy(true)
    try { await userAdmin('set_password', { id: user.id, password: pw }); setMsg({ text: 'Password set.' }); setTimeout(onClose, 900) } catch (x) { setMsg({ bad: true, text: x.message }); setBusy(false) }
  }
  return (
    <div className="overlay center" style={{ zIndex: 95 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form className="modal authform" onSubmit={save}>
        <h3>Set a new password for {user.display_name}</h3>
        <label htmlFor="sp1">New password <small>(at least 8 characters)</small></label>
        <PasswordInput id="sp1" value={pw} onChange={setPw} autoComplete="new-password" />
        {msg && <div className={msg.bad ? 'autherr' : 'authok'}>{msg.text}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn secondary" style={{ flex: 1, justifyContent: 'center' }} onClick={onClose}>Cancel</button>
          <button className="btn primary" style={{ flex: 1, justifyContent: 'center' }} disabled={busy}>Save</button>
        </div>
      </form>
    </div>
  )
}
