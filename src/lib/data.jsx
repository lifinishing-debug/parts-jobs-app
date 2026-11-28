import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'

const BUCKET = 'part-photos'

// Supabase returns at most 1000 rows per request, so page through everything.
async function fetchAll(table, select, order = 'created_at') {
  const out = []
  const size = 1000
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase.from(table).select(select).order(order, { ascending: false }).range(from, from + size - 1)
    if (error) throw error
    out.push(...data)
    if (data.length < size) break
  }
  return out
}

const check = ({ data, error }) => {
  if (error) throw error
  return data
}

const DataContext = createContext(null)

export function DataProvider({ children }) {
  const [state, setState] = useState({ customers: [], vendors: [], parts: [], jobs: [], lines: [], loaded: false, error: null })

  const reload = useCallback(async () => {
    try {
      const [customers, vendors, parts, jobs, lines] = await Promise.all([
        fetchAll('customers', 'id, name, notes, created_at'),
        fetchAll('vendors', 'id, name, notes, created_at'),
        fetchAll('parts', 'id, part_number, description, finish, notes, last_price, usual_partner_id, customer_id, created_at'),
        fetchAll('jobs', 'id, job_number, customer_id, customer_po, partner_id, status, notes, customer_total, vendor_total, created_at, updated_at'),
        fetchAll('job_parts', 'id, job_id, part_id, quantity, customer_price, vendor_price, vendor_id, finish, created_at'),
      ])
      customers.sort((a, b) => a.name.localeCompare(b.name))
      vendors.sort((a, b) => a.name.localeCompare(b.name))
      parts.sort((a, b) => a.part_number.localeCompare(b.part_number, undefined, { numeric: true }))
      const jobPartner = Object.fromEntries(jobs.map(j => [j.id, j.partner_id]))
      lines.forEach(l => { l.vid = l.vendor_id || jobPartner[l.job_id] || null })
      setState({ customers, vendors, parts, jobs, lines, loaded: true, error: null })
    } catch (error) {
      setState(s => ({ ...s, loaded: true, error }))
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const value = useMemo(() => {
    const byId = arr => Object.fromEntries(arr.map(x => [x.id, x]))
    return {
      ...state,
      reload,
      customerById: byId(state.customers),
      vendorById: byId(state.vendors),
      partById: byId(state.parts),
      jobById: byId(state.jobs),
    }
  }, [state, reload])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export const useData = () => useContext(DataContext)

/* ---------------- writes ---------------- */

const clean = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v]))

export const api = {
  async saveCustomer(id, fields) {
    const row = clean(fields)
    return check(id
      ? await supabase.from('customers').update(row).eq('id', id).select().single()
      : await supabase.from('customers').insert(row).select().single())
  },
  async deleteCustomer(id) {
    check(await supabase.from('jobs').update({ customer_id: null }).eq('customer_id', id))
    check(await supabase.from('parts').update({ customer_id: null }).eq('customer_id', id))
    check(await supabase.from('customers').delete().eq('id', id))
  },

  async saveVendor(id, fields) {
    const row = clean(fields)
    return check(id
      ? await supabase.from('vendors').update(row).eq('id', id).select().single()
      : await supabase.from('vendors').insert(row).select().single())
  },
  async deleteVendor(id) {
    check(await supabase.from('job_parts').update({ vendor_id: null }).eq('vendor_id', id))
    check(await supabase.from('jobs').update({ partner_id: null }).eq('partner_id', id))
    check(await supabase.from('parts').update({ usual_partner_id: null }).eq('usual_partner_id', id))
    check(await supabase.from('vendors').delete().eq('id', id))
  },

  async savePart(id, fields) {
    const row = clean(fields)
    return check(id
      ? await supabase.from('parts').update(row).eq('id', id).select().single()
      : await supabase.from('parts').insert(row).select().single())
  },
  async deletePart(id) {
    const photos = check(await supabase.from('part_photos').select('id, storage_path').eq('part_id', id))
    for (const p of photos) await api.deletePhoto(p)
    check(await supabase.from('parts').delete().eq('id', id))
  },

  async saveJob(id, fields) {
    const row = clean(fields)
    return check(id
      ? await supabase.from('jobs').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id).select().single()
      : await supabase.from('jobs').insert(row).select().single())
  },
  async setJobStatus(id, status) {
    check(await supabase.from('jobs').update({ status, updated_at: new Date().toISOString() }).eq('id', id))
  },
  async deleteJob(id) {
    check(await supabase.from('job_parts').delete().eq('job_id', id))
    check(await supabase.from('part_photos').update({ job_id: null }).eq('job_id', id))
    check(await supabase.from('jobs').delete().eq('id', id))
  },

  // Job totals are recalculated by the database whenever lines change.
  async addLines(jobId, lines) {
    if (!lines.length) return
    check(await supabase.from('job_parts').insert(lines.map(l => ({ ...l, job_id: jobId }))))
    await api.rememberPrices(lines)
  },
  async updateLine(id, fields) {
    check(await supabase.from('job_parts').update(fields).eq('id', id))
    if (fields.part_id) await api.rememberPrices([fields])
  },
  async deleteLine(id) {
    check(await supabase.from('job_parts').delete().eq('id', id))
  },
  // Keep each part's "last price" current so new jobs start with it.
  async rememberPrices(lines) {
    for (const l of lines) {
      if (l.part_id && Number(l.customer_price) > 0) {
        await supabase.from('parts').update({ last_price: l.customer_price }).eq('id', l.part_id)
      }
    }
  },

  /* photos */
  async listPhotos({ partId, jobId, partIds }) {
    let q = supabase.from('part_photos').select('id, part_id, job_id, storage_path, created_at').order('created_at', { ascending: false })
    if (partId) q = q.eq('part_id', partId)
    if (jobId && partIds?.length) q = q.or(`job_id.eq.${jobId},part_id.in.(${partIds.join(',')})`)
    else if (jobId) q = q.eq('job_id', jobId)
    return check(await q)
  },
  async uploadPhoto(file, { partId = null, jobId = null }) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `${partId || 'job-' + jobId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
    check(await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined }))
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
    return check(await supabase.from('part_photos').insert({ part_id: partId, job_id: jobId, storage_path: data.publicUrl }).select().single())
  },
  async deletePhoto(photo) {
    const marker = `/${BUCKET}/`
    const at = photo.storage_path.indexOf(marker)
    if (at >= 0) {
      const path = decodeURIComponent(photo.storage_path.slice(at + marker.length))
      check(await supabase.storage.from(BUCKET).remove([path]))
    }
    check(await supabase.from('part_photos').delete().eq('id', photo.id))
  },
}
