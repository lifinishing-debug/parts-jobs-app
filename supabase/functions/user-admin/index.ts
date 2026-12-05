// user-admin: creates and manages sign-in accounts for the Companion Tool.
// Runs with the service key (server side only). Callers:
//   setup        – anyone, but ONLY while no account exists yet, or while the recovery switch
//                  (table login_recovery, set by the Supabase account owner) is on
//   list/create/update/set_password – signed-in office users only
// Sign-in is by name: the name is turned into a private address <name>@login.lifinishing.com
// that is never emailed.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (error: string, status = 400) => reply({ error }, status)

const DOMAIN = 'login.lifinishing.com'
const cleanName = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '.')
const validName = (u: string) => /^[a-z0-9._-]{2,30}$/.test(u)
const validPw = (p: unknown) => typeof p === 'string' && p.length >= 8 && p.length <= 72
const ROLES = ['office', 'field', 'driver'] // field = driver + photos pages; driver = driver page only

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return null
  const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).maybeSingle()
  return p && p.active ? p : null
}

async function activeOfficeCount(exceptId?: string) {
  let q = admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'office').eq('active', true)
  if (exceptId) q = q.neq('id', exceptId)
  const { count } = await q
  return count ?? 0
}

async function createAccount(username: string, display_name: string, role: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email: `${username}@${DOMAIN}`, password, email_confirm: true,
    user_metadata: { username, display_name },
  })
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new Error('That sign-in name is already used.')
    throw new Error(error.message)
  }
  const { error: e2 } = await admin.from('profiles').insert({ id: data.user.id, username, display_name, role, active: true })
  if (e2) {
    await admin.auth.admin.deleteUser(data.user.id)
    throw new Error(/unique|duplicate/i.test(e2.message) ? 'That sign-in name is already used.' : e2.message)
  }
  return { id: data.user.id, username, display_name, role, active: true }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('POST only', 405)
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return fail('Bad request') }
  const action = String(body.action || '')

  try {
    if (action === 'setup') {
      // Allowed only when no account exists yet, or the recovery switch is on
      const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true })
      const { data: rec } = await admin.from('login_recovery').select('open').eq('id', 1).maybeSingle()
      const recovery = (count ?? 0) > 0 && !!rec?.open
      if ((count ?? 0) > 0 && !recovery) return fail('Setup is already done. Sign in instead.', 403)
      const username = cleanName(body.username)
      const display_name = String(body.display_name || '').trim()
      if (!validName(username)) return fail('Sign-in name: 2–30 letters or numbers.')
      if (!display_name) return fail('Enter your name.')
      if (!validPw(body.password)) return fail('Password must be at least 8 characters.')
      const user = await createAccount(username, display_name, 'office', body.password as string)
      if (recovery) await admin.from('login_recovery').update({ open: false, updated_at: new Date().toISOString() }).eq('id', 1)
      return reply({ user })
    }

    const me = await caller(req)
    if (!me) return fail('Please sign in again.', 401)
    if (me.role !== 'office') return fail('Only office accounts can manage users.', 403)

    if (action === 'list') {
      const { data, error } = await admin.from('profiles').select('*').order('created_at')
      if (error) throw error
      return reply({ users: data })
    }

    if (action === 'create') {
      const username = cleanName(body.username)
      const display_name = String(body.display_name || '').trim()
      const role = String(body.role || '')
      if (!validName(username)) return fail('Sign-in name: 2–30 letters or numbers.')
      if (!display_name) return fail('Enter a name.')
      if (!ROLES.includes(role)) return fail('Pick what they can use.')
      if (!validPw(body.password)) return fail('Password must be at least 8 characters.')
      return reply({ user: await createAccount(username, display_name, role, body.password as string) })
    }

    if (action === 'set_password') {
      const id = String(body.id || '')
      if (!validPw(body.password)) return fail('Password must be at least 8 characters.')
      const { error } = await admin.auth.admin.updateUserById(id, { password: body.password as string })
      if (error) throw error
      return reply({ ok: true })
    }

    if (action === 'update') {
      const id = String(body.id || '')
      const { data: cur } = await admin.from('profiles').select('*').eq('id', id).maybeSingle()
      if (!cur) return fail('No such account.', 404)
      const patch: Record<string, unknown> = {}
      if (body.display_name !== undefined) {
        const d = String(body.display_name).trim()
        if (!d) return fail('Enter a name.')
        patch.display_name = d
      }
      if (body.role !== undefined) {
        if (!ROLES.includes(String(body.role))) return fail('Pick what they can use.')
        patch.role = body.role
      }
      if (body.active !== undefined) patch.active = !!body.active
      const losesOffice = cur.role === 'office' && cur.active && ((patch.role !== undefined && patch.role !== 'office') || patch.active === false)
      if (losesOffice && (await activeOfficeCount(id)) === 0) return fail('There must always be at least one office account that is turned on.')
      const { data, error } = await admin.from('profiles').update(patch).eq('id', id).select().single()
      if (error) throw error
      // Turned off: block sign-in and end their sessions. Turned back on: allow again.
      if (patch.active === false) await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' })
      if (patch.active === true) await admin.auth.admin.updateUserById(id, { ban_duration: 'none' })
      return reply({ user: data })
    }

    return fail('Unknown action')
  } catch (e) {
    return fail((e as Error).message || 'Something went wrong', 500)
  }
})
