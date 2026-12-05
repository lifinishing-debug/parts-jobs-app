import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useData } from '../lib/data'
import { emailsOf } from './PeoplePanels'
import { Icon } from './ui'

/*
  Email a vendor PO or a customer invoice — with the wrong-recipient safeguards:
  1. Addresses come only from this document's own company (no list of every vendor).
  2. Warnings: not saved on this company, different domain, never emailed before.
     Blocked: an address saved on a DIFFERENT company.
  3. A big confirmation screen; the button names the company ("Send to Tronic plating").
  4. 30-second hold with Undo (held on the server, so closing the page doesn't skip it).
  5. Test mode (Settings): everything goes only to the test address.
  The server checks 1, 2 (blocked/unsaved), the document's company and test mode again.
*/

const norm = e => String(e || '').trim().toLowerCase()
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
const domainOf = e => norm(e).split('@')[1] || ''
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m))

export const DEFAULT_PO_MESSAGE = 'Hello,\n\nPlease see the attached purchase order {PO}.\n\nThank you,\n{COMPANY}\n{PHONE}'
export const DEFAULT_PAPERWORK_MESSAGE = 'Hello,\n\nPlease see the attached {DOCS} for your PO {CUSTPO}.\n\nThank you,\n{COMPANY}\n{PHONE}'
export const DEFAULT_INVOICE_MESSAGE = 'Hello,\n\nPlease see the attached invoice {INVOICE} for your PO {CUSTPO}.\n\nThank you for your business!\n{COMPANY}\n{PHONE}'

// html2pdf turns the on-screen document into a PDF (loaded only when needed)
let pdfLib = null
const loadPdfLib = () => pdfLib || (pdfLib = new Promise((resolve, reject) => {
  if (window.html2pdf) return resolve(window.html2pdf)
  const s = document.createElement('script')
  s.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js'
  s.onload = () => (window.html2pdf ? resolve(window.html2pdf) : reject(new Error('PDF maker did not load')))
  s.onerror = () => { pdfLib = null; reject(new Error('Could not load the PDF maker. Check the internet connection.')) }
  document.head.appendChild(s)
}))
export async function makePdf(node, filename, landscape = false) {
  const html2pdf = await loadPdfLib()
  const uri = await html2pdf().set({
    margin: [8, 8, 8, 8], filename,
    image: { type: 'jpeg', quality: 0.92 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
    jsPDF: { unit: 'mm', format: 'letter', orientation: landscape ? 'landscape' : 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] },
  }).from(node).outputPdf('datauristring')
  return uri.split(',')[1]
}

// Save the on-screen document as a PDF file on this computer/phone
export async function downloadPdf(node, filename, landscape = false) {
  const b64 = await makePdf(node, filename, landscape)
  const a = document.createElement('a')
  a.href = 'data:application/pdf;base64,' + b64
  a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
}

// "Emailed Dec 5 to …" / "Not sent yet" for one PO, or for each of a job's papers (invoice, packing, cert)
const DOC_NAMES = { invoice: 'Invoice', packing: 'Packing list', cert: 'Cert', po: 'PO' }
export function SentStatus({ docType, docId, refresh = 0, docs }) {
  const [rows, setRows] = useState(null)
  useEffect(() => {
    let off = false
    supabase.from('email_log').select('created_at, status, to_addrs, cc_addrs, delivered_to, test_mode, doc_type, doc_id, docs')
      .eq('doc_type', docType).eq('doc_id', docId).order('created_at', { ascending: false }).limit(30)
      .then(({ data }) => { if (!off) setRows((data || []).filter(r => r.doc_type === docType && r.doc_id === docId)) })
    return () => { off = true }
  }, [docType, docId, refresh])
  if (!rows) return null
  const day = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const has = (r, d) => (r.docs && r.docs.length ? r.docs : [docType === 'po' ? 'po' : 'invoice']).includes(d)
  const pill = (d, label) => {
    const pending = rows.find(r => (r.status === 'holding' || r.status === 'sending') && has(r, d))
    const sent = rows.find(r => r.status === 'sent' && has(r, d))
    if (pending) return <span key={d} className="sentstat wait">{label ? label + ': ' : ''}Sending…</span>
    if (!sent) return <span key={d} className="sentstat none">{label ? label + ': not sent' : 'Not sent yet'}</span>
    const who = [...(sent.to_addrs || []), ...(sent.cc_addrs || [])].join(', ')
    return <span key={d} className="sentstat ok" title={(sent.test_mode ? `Test mode: went to ${(sent.delivered_to || []).join(', ')}. ` : '') + `To ${who}`}>✓ {label ? `${label} ${sent.test_mode ? 'test-emailed' : 'emailed'}` : (sent.test_mode ? 'Test email' : 'Emailed')} {day(sent.created_at)}{label ? '' : ` to ${who}`}</span>
  }
  if (!docs) return pill(docType === 'po' ? 'po' : 'invoice', '')
  return <span className="sentstats">{docs.map(d => pill(d, DOC_NAMES[d]))}</span>
}

async function callSend(body) {
  const { data, error } = await supabase.functions.invoke('send-email', { body })
  if (error) {
    let msg = error.message, extra = {}
    try { const j = await error.context.json(); if (j?.error) { msg = j.error; extra = j } } catch { /* not json */ }
    const e = new Error(msg); Object.assign(e, extra); throw e
  }
  if (data?.error) { const e = new Error(data.error); Object.assign(e, data); throw e }
  return data
}

// attachments: [{ doc, title, filename, getNode }]. Without it, one PDF from getNode/docLabel (vendor PO).
const nice = list => list.length < 2 ? (list[0] || '') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]
export default function EmailWindow({ docType, docId, docLabel, summary, company, getNode, vars, onClose, onSent, attachments }) {
  const { settings, customers, vendors } = useData()
  const atts = attachments || [{ doc: docType === 'po' ? 'po' : 'invoice', title: docLabel, filename: `${docLabel}.pdf`, getNode }]
  const [use, setUse] = useState(() => atts.map(a => a.doc))
  const chosen = atts.filter(a => use.includes(a.doc))
  const lower = a => (a.doc === 'invoice' || a.doc === 'po' ? a.title : a.title.toLowerCase())
  const what = nice(chosen.map(lower))
  const kind = docType === 'po' ? 'vendor' : 'customer'
  const saved = emailsOf(company || {}).map(e => ({ ...e, email: norm(e.email) })).filter(e => e.email)
  const [to, setTo] = useState(saved[0]?.email ? [saved[0].email] : [])
  const [cc, setCc] = useState(saved.slice(1).map(e => e.email))
  const [extraInput, setExtraInput] = useState('')
  const [extras, setExtras] = useState([]) // typed-in addresses (go in CC)
  const tpl = docType === 'po' ? (settings.email_po_message || DEFAULT_PO_MESSAGE) : (settings.email_invoice_message || DEFAULT_INVOICE_MESSAGE)
  const allVars = { COMPANY: settings.company_name || 'Long Island Finishing', PHONE: settings.phone || '', ...vars }
  const autoSubject = () => docType === 'po'
    ? `Purchase Order ${vars.PO} from ${allVars.COMPANY}`
    : `${what.charAt(0).toUpperCase() + what.slice(1)}${vars.CUSTPO ? ` for your PO ${vars.CUSTPO}` : ''} from ${allVars.COMPANY}`
  const autoMessage = () => {
    if (docType === 'po') return fill(tpl, allVars)
    const hasInv = chosen.some(a => a.doc === 'invoice')
    const others = chosen.filter(a => a.doc !== 'invoice').map(lower)
    if (hasInv && !others.length) return fill(tpl, allVars)
    if (hasInv) return fill(tpl, allVars).replace(/\n\n(Thank you)/, `\n\nAlso attached: ${nice(others)}.\n\n$1`)
    return fill(DEFAULT_PAPERWORK_MESSAGE, { ...allVars, DOCS: what })
  }
  const [subject, setSubject] = useState(autoSubject)
  const [message, setMessage] = useState(autoMessage)
  const [edited, setEdited] = useState({ s: false, m: false })
  // Re-word the subject/message when attachments are ticked on/off (unless typed over)
  useEffect(() => {
    if (!edited.s) setSubject(autoSubject())
    if (!edited.m) setMessage(autoMessage())
  }, [use.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState('compose') // compose → confirm → holding → done
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [held, setHeld] = useState(null) // { id, send_after, test_mode, delivered_to }
  const [left, setLeft] = useState(0)
  const [result, setResult] = useState(null) // sent | cancelled | failed
  const [history, setHistory] = useState([])
  const [everSent, setEverSent] = useState(null)

  // Past emails: for "never emailed before" and this document's own history
  useEffect(() => {
    supabase.from('email_log').select('id, created_at, status, to_addrs, cc_addrs, delivered_to, test_mode, sent_by_name, doc_type, doc_id, error')
      .order('created_at', { ascending: false }).limit(500)
      .then(({ data }) => {
        const rows = data || []
        setHistory(rows.filter(r => r.doc_type === docType && r.doc_id === docId))
        setEverSent(new Set(rows.filter(r => r.status === 'sent' && !r.test_mode).flatMap(r => [...(r.to_addrs || []), ...(r.cc_addrs || [])])))
      })
  }, [docType, docId])

  // Address → the OTHER company it's saved on (to block it)
  const elsewhere = useMemo(() => {
    const m = new Map()
    for (const r of [...vendors, ...customers]) {
      if (r.id === company?.id) continue
      for (const e of emailsOf(r)) { const n = norm(e.email); if (n && !saved.some(s => s.email === n)) m.set(n, r.name) }
    }
    return m
  }, [vendors, customers, company?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const recipients = [...to, ...cc.filter(e => !to.includes(e)), ...extras.filter(e => !to.includes(e) && !cc.includes(e))]
  const ownDomains = new Set(saved.map(e => domainOf(e.email)))
  const blocked = recipients.filter(e => elsewhere.has(e))
  const notSaved = recipients.filter(e => !saved.some(s => s.email === e))
  const odd = recipients.filter(e => ownDomains.size && !ownDomains.has(domainOf(e)))
  const never = everSent ? recipients.filter(e => !everSent.has(e)) : []
  const needsCheck = notSaved.length || odd.length || never.length
  const test = !settings.email_live

  const toggle = (list, set, e) => set(list.includes(e) ? list.filter(x => x !== e) : [...list, e])
  const addExtra = () => {
    const e = norm(extraInput)
    if (!validEmail(e)) { setErr('That isn’t a valid email address.'); return }
    if (elsewhere.has(e)) { setErr(`Blocked: ${e} is saved on ${elsewhere.get(e)}, not ${company.name}.`); return }
    setErr(''); setExtras(x => (x.includes(e) ? x : [...x, e])); setExtraInput('')
  }

  const send = async () => {
    setErr(''); setBusy('Making the PDF…')
    try {
      if (!chosen.length) throw new Error('Pick at least one document to attach.')
      const files = []
      for (const a of chosen) {
        const node = a.getNode()
        if (!node) throw new Error(`The ${a.title.toLowerCase()} isn’t on screen. Close this and open the paperwork again.`)
        if (chosen.length > 1) setBusy(`Making ${a.title.toLowerCase()} PDF…`)
        files.push({ doc: a.doc, filename: a.filename, pdf_base64: await makePdf(node, a.filename) })
      }
      setBusy('Sending…')
      const out = await callSend({
        action: 'send', doc_type: docType, doc_id: docId, company_id: company.id,
        to, cc: [...cc.filter(e => !to.includes(e)), ...extras], subject, message,
        attachments: files,
        ok_extra: notSaved.length > 0 && checked,
      })
      setHeld(out); setStep('holding')
    } catch (e) { setErr(e.message) }
    setBusy('')
  }
  const undo = async () => {
    setBusy('Stopping…')
    try { await callSend({ action: 'cancel', id: held.id }); setResult({ status: 'cancelled' }); setStep('done') } catch (e) { setErr(e.message) }
    setBusy('')
  }

  // Countdown, then watch the log until it's sent or failed
  useEffect(() => {
    if (step !== 'holding' || !held) return
    const t = setInterval(async () => {
      const s = Math.max(0, Math.ceil((new Date(held.send_after).getTime() - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) {
        const { data } = await supabase.from('email_log').select('status, error').eq('id', held.id).maybeSingle()
        if (data && ['sent', 'failed', 'cancelled'].includes(data.status)) { setResult(data); setStep('done'); clearInterval(t); if (data.status === 'sent') onSent?.(chosen.map(a => a.doc)) }
      }
    }, 1000)
    return () => clearInterval(t)
  }, [step, held])

  if (!company) {
    return (
      <div className="overlay center" style={{ zIndex: 95 }}>
        <div className="modal emailwin"><h3>Can’t email this</h3><p>This document has no {kind}. Add one first.</p><button className="btn secondary" onClick={onClose}>Close</button></div>
      </div>
    )
  }

  return (
    <div className="overlay center" style={{ zIndex: 95 }} onMouseDown={e => { if (e.target === e.currentTarget && step !== 'holding') onClose() }}>
      <div className="modal emailwin" role="dialog" aria-label={`Email ${docLabel}`}>
        {test && <div className="emtest"><b>TEST MODE</b> · nothing goes to {company.name}. It goes only to <b>{settings.email_test_to || 'lifinishing@gmail.com'}</b>. (Settings → Email)</div>}

        {step === 'compose' && <>
          <div className="emhead">
            <span className="emkind">Email {docType === 'po' ? 'purchase order' : 'paperwork'} to {kind}</span>
            <div className="emcompany">{company.name}</div>
            <div className="muted small">{docLabel}{summary ? ` · ${summary}` : ''}</div>
          </div>
          {!saved.length && <div className="emwarn bad">{company.name} has no email saved. Add it on the {kind}’s page first, or type one below and confirm it.</div>}
          {saved.length > 0 && <>
            <div className="emlbl">Send to (saved on {company.name})</div>
            <div className="emaddrs">
              {saved.map(s => (
                <div key={s.email} className="emaddr">
                  <span><b>{s.email}</b>{s.label ? <small> · {s.label}</small> : null}</span>
                  <label className={to.includes(s.email) ? 'on' : ''}><input type="checkbox" checked={to.includes(s.email)} onChange={() => { toggle(to, setTo, s.email); setCc(c => c.filter(x => x !== s.email)) }} /> To</label>
                  <label className={cc.includes(s.email) ? 'on' : ''}><input type="checkbox" checked={cc.includes(s.email)} onChange={() => { toggle(cc, setCc, s.email); setTo(t => t.filter(x => x !== s.email)) }} /> CC</label>
                </div>
              ))}
            </div>
          </>}
          {extras.length > 0 && <div className="emaddrs">{extras.map(e => (
            <div key={e} className="emaddr extra"><span><b>{e}</b><small> · typed in (CC)</small></span><button className="btn ghost small" onClick={() => setExtras(x => x.filter(y => y !== e))}>Remove</button></div>
          ))}</div>}
          <div className="emextra">
            <input type="email" placeholder="Add another address (CC)" value={extraInput} onChange={e => setExtraInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addExtra() }} />
            <button className="btn secondary small" disabled={!extraInput.trim()} onClick={addExtra}>Add</button>
          </div>
          <div className="emlbl">Subject</div>
          <input className="eminput" value={subject} onChange={e => { setSubject(e.target.value); setEdited(x => ({ ...x, s: true })) }} />
          <div className="emlbl">Message</div>
          <textarea className="eminput" rows={7} value={message} onChange={e => { setMessage(e.target.value); setEdited(x => ({ ...x, m: true })) }} />
          {atts.length > 1 ? <>
            <div className="emlbl">Attach (each is its own PDF, made from the paperwork on screen)</div>
            <div className="ematts">{atts.map(a => (
              <label key={a.doc} className={'ematt' + (use.includes(a.doc) ? ' on' : '')}><input type="checkbox" checked={use.includes(a.doc)} onChange={() => setUse(u => (u.includes(a.doc) ? u.filter(x => x !== a.doc) : [...u, a.doc]))} /> <Icon name="file" size={15} /> {a.filename}</label>
            ))}</div>
          </> : <div className="emattach"><Icon name="file" size={16} /> {atts[0].filename} (made from the document on screen)</div>}
          {blocked.length > 0 && <div className="emwarn bad">Blocked: {blocked.map(e => `${e} is saved on ${elsewhere.get(e)}`).join('; ')}.</div>}
          {history.length > 0 && <div className="emhist"><b>Emailed before:</b> {history.slice(0, 3).map(h => `${new Date(h.created_at).toLocaleString()} → ${(h.to_addrs || []).join(', ')} (${h.status}${h.test_mode ? ', test' : ''})`).join(' · ')}</div>}
          {err && <div className="emwarn bad">{err}</div>}
          <div className="embtns">
            <button className="btn secondary" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={!to.length || !chosen.length || blocked.length > 0} onClick={() => { setErr(''); setChecked(false); setStep('confirm') }}>Review before sending</button>
          </div>
        </>}

        {step === 'confirm' && <>
          <div className="emconfirm">
            <div className="emkind">You are about to email</div>
            <div className="emcompany big">{company.name}</div>
            <div className="emdoc">{docType === 'po' ? docLabel : what.charAt(0).toUpperCase() + what.slice(1)}{summary ? ` · ${summary}` : ''}</div>
            <table className="emtable"><tbody>
              <tr><th>To</th><td>{to.join(', ')}</td></tr>
              {[...cc.filter(e => !to.includes(e)), ...extras].length > 0 && <tr><th>CC</th><td>{[...cc.filter(e => !to.includes(e)), ...extras].join(', ')}</td></tr>}
              <tr><th>Subject</th><td>{subject}</td></tr>
              <tr><th>Attached</th><td>{chosen.map(a => a.filename).join(', ')}</td></tr>
              {test && <tr><th>Test mode</th><td>Goes only to <b>{settings.email_test_to || 'lifinishing@gmail.com'}</b></td></tr>}
            </tbody></table>
          </div>
          {notSaved.length > 0 && <div className="emwarn">Not saved on {company.name}: <b>{notSaved.join(', ')}</b></div>}
          {odd.length > 0 && <div className="emwarn">Different from {company.name}’s usual email: <b>{odd.join(', ')}</b></div>}
          {never.length > 0 && <div className="emwarn">Never emailed before: <b>{never.join(', ')}</b></div>}
          {needsCheck > 0 && <label className="emcheck"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /> I checked these addresses and they’re right for {company.name}.</label>}
          {err && <div className="emwarn bad">{err}</div>}
          <div className="embtns">
            <button className="btn secondary" disabled={!!busy} onClick={() => setStep('compose')}>Back</button>
            <button className="btn primary emsend" disabled={!!busy || (needsCheck > 0 && !checked)} onClick={send}>{busy || `Send to ${company.name}`}</button>
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>You’ll have 30 seconds to undo after pressing Send.</p>
        </>}

        {step === 'holding' && held && <>
          <div className="emhold">
            <div className="emcount">{left || '…'}</div>
            <div><b>Sending to {company.name}{held.test_mode ? ' (test: only to ' + (held.delivered_to || []).join(', ') + ')' : ''}</b><br /><span className="muted small">{left ? `in ${left} seconds. Press Undo to stop it.` : 'Sending now…'}</span></div>
          </div>
          {err && <div className="emwarn bad">{err}</div>}
          <div className="embtns">
            <button className="btn primary emundo" disabled={!!busy || left === 0} onClick={undo}>{busy || 'Undo'}</button>
          </div>
          <p className="muted small">It’s safe to close this window: the email is held by the app and sends (or not) either way.</p>
          <div className="embtns"><button className="btn ghost small" onClick={onClose}>Close window</button></div>
        </>}

        {step === 'done' && result && <>
          <div className={'emresult ' + result.status}>
            {result.status === 'sent' && <>✓ Sent{held?.test_mode ? ` (test) to ${(held.delivered_to || []).join(', ')}` : ` to ${company.name}`}.</>}
            {result.status === 'cancelled' && <>Stopped. Nothing was sent.</>}
            {result.status === 'failed' && <>Not sent: {result.error || 'unknown problem'}</>}
          </div>
          <div className="embtns"><button className="btn primary" onClick={onClose}>Done</button></div>
        </>}
      </div>
    </div>
  )
}
