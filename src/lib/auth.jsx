import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '../supabase'

/*
  Sign-in. People sign in with a name and password. The name is turned into a private
  address (<name>@login.lifinishing.com) that only exists for signing in and is never emailed.
  Roles: office = everything; field = driver page + photos page.
  The device stays signed in until the person signs out.
*/
export const LOGIN_DOMAIN = 'login.lifinishing.com'
export const cleanName = s => String(s || '').trim().toLowerCase().replace(/\s+/g, '.')

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = still checking
  const [profile, setProfile] = useState(undefined)
  const [setupNeeded, setSetupNeeded] = useState(null) // false, 'first' or 'recovery'
  const userId = session?.user?.id || null

  useEffect(() => {
    let live = true
    supabase.auth.getSession().then(({ data }) => { if (live) setSession(data.session || null) })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s || null))
    return () => { live = false; sub.subscription.unsubscribe() }
  }, [])

  const loadProfile = useCallback(async () => {
    if (!userId) return
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    setProfile(error ? null : data || null)
  }, [userId])

  useEffect(() => {
    if (session === undefined) return
    if (!userId) {
      setProfile(null)
      supabase.rpc('setup_state').then(({ data, error }) => setSetupNeeded(error ? false : data || false))
      return
    }
    setProfile(undefined)
    loadProfile()
  }, [session === undefined, userId, loadProfile]) // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async (name, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: `${cleanName(name)}@${LOGIN_DOMAIN}`, password })
    if (error) {
      if (/banned/i.test(error.message)) throw new Error('This account is turned off. Ask the office.')
      if (/invalid/i.test(error.message)) throw new Error('Name or password is wrong.')
      throw new Error(error.message)
    }
  }
  const signOut = async () => { await supabase.auth.signOut() }
  const changePassword = async password => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw new Error(error.message)
  }
  const setupDone = () => setSetupNeeded(false)

  const ready = session !== undefined && (userId ? profile !== undefined : setupNeeded !== null)
  const value = { ready, session, profile, setupNeeded, signIn, signOut, changePassword, setupDone, reloadProfile: loadProfile }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/* Calls the server function that manages accounts (only office can use it, except first-time setup) */
export async function userAdmin(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('user-admin', { body: { action, ...payload } })
  if (error) {
    let msg = error.message
    try { const j = await error.context.json(); if (j?.error) msg = j.error } catch { /* not json */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data
}
