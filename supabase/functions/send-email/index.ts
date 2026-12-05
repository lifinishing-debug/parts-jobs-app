// send-email: emails a vendor PO, or a job's customer paperwork (invoice, packing list, certificate), with the wrong-recipient safeguards
// enforced here on the server (the app checks them too, but these can't be skipped):
//   • only signed-in office accounts can send
//   • the document must belong to the company it's being sent to (PO → its vendor, invoice → its customer)
//   • an address saved on a DIFFERENT customer/vendor is blocked
//   • an address not saved on this company needs an explicit OK from the sender
//   • TEST MODE (Settings, on until the owner turns on live sending): everything goes only to the
//     test address with "[TEST – would have gone to …]" in the subject
//   • every email is held 30 seconds before it goes, so it can be undone ("cancel"), and logged
// Needs the secret RESEND_API_KEY (Supabase → Edge Functions → Secrets). Optional EMAIL_FROM.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const HOLD_SECONDS = 30
const REPLY_TO = 'accounting@lifinishing.com'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => reply({ error, ...extra }, status)

const norm = (e: unknown) => String(e ?? '').trim().toLowerCase()
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
type Rec = { id: string; name: string; email?: string | null; emails?: { email: string }[] | null }
const emailsOf = (r: Rec) => {
  const list = Array.isArray(r.emails) ? r.emails.map(x => norm(x?.email)).filter(Boolean) : []
  if (r.email && !list.includes(norm(r.email))) list.unshift(norm(r.email))
  return list
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data } = await admin.auth.getUser(token)
  if (!data?.user) return null
  const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).maybeSingle()
  return p && p.active && p.role === 'office' ? p : null
}

// Sends one held email once its 30 seconds are up, unless it was cancelled
async function deliver(logId: string, payload: Record<string, unknown>) {
  const { data: row } = await admin.from('email_log').select('status, send_after').eq('id', logId).single()
  if (!row) return
  const wait = new Date(row.send_after).getTime() - Date.now()
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  // Claim it: only a still-held email moves to "sending" (so Undo and a double send can't race)
  const { data: claimed } = await admin.from('email_log').update({ status: 'sending' }).eq('id', logId).eq('status', 'holding').select('id')
  if (!claimed?.length) return
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) {
    await admin.from('email_log').update({ status: 'failed', error: 'Email isn’t set up yet: the Resend key is missing in Supabase.' }).eq('id', logId)
    return
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': logId },
      body: JSON.stringify(payload),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(out?.message || `Resend said ${res.status}`)
    await admin.from('email_log').update({ status: 'sent', sent_at: new Date().toISOString(), resend_id: out?.id || null }).eq('id', logId)
  } catch (e) {
    await admin.from('email_log').update({ status: 'failed', error: (e as Error).message }).eq('id', logId)
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('POST only', 405)
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return fail('Bad request') }
  const me = await caller(req)
  if (!me) return fail('Only signed-in office accounts can send email.', 401)

  try {
    if (body.action === 'cancel') {
      const { data } = await admin.from('email_log').update({ status: 'cancelled' }).eq('id', String(body.id || '')).eq('status', 'holding').select('id')
      return data?.length ? reply({ ok: true }) : fail('Too late to undo: it was already sent.', 409)
    }
    if (body.action !== 'send') return fail('Unknown action')

    // 1. The document and the company it belongs to
    const docType = String(body.doc_type || '')
    const docId = String(body.doc_id || '')
    let company: Rec | null = null, kind: 'vendor' | 'customer', docLabel = ''
    if (docType === 'po') {
      const { data: po } = await admin.from('vendor_pos').select('id, po_number, vendor_id, status').eq('id', docId).maybeSingle()
      if (!po) return fail('That PO wasn’t found.')
      if (po.status === 'void') return fail('That PO is void; it can’t be emailed.')
      kind = 'vendor'; docLabel = `PO ${po.po_number}`
      const { data } = await admin.from('vendors').select('id, name, email, emails').eq('id', po.vendor_id).maybeSingle()
      company = data
    } else if (docType === 'invoice') {
      // "invoice" = the job's customer paperwork: any of invoice, packing list, certificate
      const { data: job } = await admin.from('jobs').select('id, job_number, invoice_number, customer_id').eq('id', docId).maybeSingle()
      if (!job) return fail('That job wasn’t found.')
      kind = 'customer'
      const names: Record<string, string> = { invoice: `Invoice ${job.invoice_number || job.job_number}`, packing: 'Packing list', cert: 'Certificate' }
      const ds = Array.isArray(body.attachments) ? (body.attachments as { doc?: string }[]).map(a => String(a?.doc || '')) : ['invoice']
      docLabel = ds.includes('invoice') ? names.invoice : `Job ${job.job_number}`
      const rest = ds.filter(d => d !== 'invoice').map(d => names[d]).filter(Boolean)
      if (rest.length) docLabel += ` + ${rest.join(' + ').toLowerCase()}`
      const { data } = await admin.from('customers').select('id, name, email, emails').eq('id', job.customer_id).maybeSingle()
      company = data
    } else return fail('Unknown document.')
    if (!company) return fail('This document has no company to send it to.')
    // The app says who it's sending to; it must be the document's own company
    if (String(body.company_id || '') !== company.id) return fail(`Stopped: this document belongs to ${company.name}, not the company chosen.`, 409)

    // 2. Recipients
    const to = [...new Set((Array.isArray(body.to) ? body.to : []).map(norm).filter(Boolean))]
    const cc = [...new Set((Array.isArray(body.cc) ? body.cc : []).map(norm).filter(Boolean))].filter(e => !to.includes(e))
    const all = [...to, ...cc]
    if (!to.length) return fail('Pick at least one address to send to.')
    if (all.length > 10) return fail('That’s too many addresses (10 at most).')
    const bad = all.filter(e => !validEmail(e))
    if (bad.length) return fail(`Not a valid email address: ${bad.join(', ')}`)
    const own = emailsOf(company)
    // An address saved on any OTHER customer or vendor is blocked outright
    const [{ data: vs }, { data: cs }] = await Promise.all([
      admin.from('vendors').select('id, name, email, emails'),
      admin.from('customers').select('id, name, email, emails'),
    ])
    const others: { e: string; name: string }[] = []
    for (const r of [...(vs || []), ...(cs || [])] as Rec[]) {
      if (r.id === company.id) continue
      for (const e of emailsOf(r)) if (all.includes(e) && !own.includes(e)) others.push({ e, name: r.name })
    }
    if (others.length) return fail(`Blocked: ${others.map(o => `${o.e} belongs to ${o.name}`).join('; ')}.`, 409, { blocked: others })
    const extra = all.filter(e => !own.includes(e))
    if (extra.length && body.ok_extra !== true) return fail(`Not saved on ${company.name}: ${extra.join(', ')}. Confirm these addresses to send.`, 409, { extra })

    // 3. Test mode or live
    const { data: settings } = await admin.from('app_settings').select('*').limit(1).single()
    const live = !!settings?.email_live
    const testTo = norm(settings?.email_test_to || 'lifinishing@gmail.com')
    const subject0 = String(body.subject || docLabel).slice(0, 200)
    const subject = live ? subject0 : `[TEST – would have gone to ${company.name}: ${all.join(', ')}] ${subject0}`
    const delivered = live ? all : [testTo]

    // 4. Attachments (PDFs made in the app). New form: attachments[{doc, filename, pdf_base64}]; old form: one pdf_base64
    const allowed = docType === 'po' ? ['po'] : ['invoice', 'packing', 'cert']
    const raw = Array.isArray(body.attachments)
      ? (body.attachments as Record<string, unknown>[])
      : [{ doc: docType === 'po' ? 'po' : 'invoice', filename: body.filename, pdf_base64: body.pdf_base64 }]
    if (!raw.length) return fail('Nothing is attached. Pick at least one document.')
    if (raw.length > 4) return fail('Too many attachments.')
    const files: { filename: string; content: string }[] = []
    const docs: string[] = []
    let total = 0
    for (const a of raw) {
      const doc = String(a?.doc || '')
      if (!allowed.includes(doc)) return fail('That document can’t be attached here.')
      if (docs.includes(doc)) continue
      const pdf = String(a?.pdf_base64 || '')
      if (!pdf || pdf.length < 100) return fail('A PDF is missing.')
      total += pdf.length
      files.push({ filename: String(a?.filename || `${docLabel}.pdf`).replace(/[^\w .#+-]/g, '').slice(0, 120) || 'document.pdf', content: pdf })
      docs.push(doc)
    }
    if (total > 28_000_000) return fail('The PDFs are too large to email together. Try sending fewer at once, or turn off pictures on the packing list.')

    const message = String(body.message || '').slice(0, 5000)
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;line-height:1.5">${esc(message).replace(/\n/g, '<br>')}</div>`
      + (live ? '' : `<p style="font-family:Arial;font-size:12px;color:#c00">TEST EMAIL from the Companion Tool. In live mode this would have gone to ${esc(company.name)}: ${esc(all.join(', '))}.</p>`)

    const sendAfter = new Date(Date.now() + HOLD_SECONDS * 1000).toISOString()
    const { data: log, error: logErr } = await admin.from('email_log').insert({
      sent_by: me.id, sent_by_name: me.display_name, doc_type: docType, doc_id: docId, doc_label: docLabel,
      company_kind: kind!, company_id: company.id, company_name: company.name,
      to_addrs: to, cc_addrs: cc, delivered_to: delivered, subject, test_mode: !live, status: 'holding', send_after: sendAfter, docs,
    }).select('id').single()
    if (logErr) throw logErr

    const payload = {
      from: Deno.env.get('EMAIL_FROM') || 'Long Island Finishing <onboarding@resend.dev>',
      to: live ? to : [testTo],
      ...(live && cc.length ? { cc } : {}),
      ...(live ? { bcc: [REPLY_TO] } : {}),
      reply_to: live ? REPLY_TO : testTo,
      subject, html,
      attachments: files,
    }
    const job = deliver(log.id, payload)
    // Keep running after we answer, so closing the page doesn't skip or cancel the send
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime
    if (rt?.waitUntil) rt.waitUntil(job); else await job
    return reply({ id: log.id, send_after: sendAfter, test_mode: !live, delivered_to: delivered })
  } catch (e) {
    return fail((e as Error).message || 'Something went wrong', 500)
  }
})
