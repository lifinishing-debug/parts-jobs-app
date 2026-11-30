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

const CONTACT = 'contact_name, phone, email, address, city, state, zip'

const DataContext = createContext(null)

export function DataProvider({ children }) {
  const [state, setState] = useState({ customers: [], vendors: [], parts: [], jobs: [], lines: [], lots: [], photos: [], pos: [], finishes: [], settings: {}, loaded: false, error: null })

  const reload = useCallback(async () => {
    try {
      const [customers, vendors, parts, jobs, lines, lots, photos, pos, finishes, settingsRows] = await Promise.all([
        fetchAll('customers', `id, name, notes, ${CONTACT}, created_at`),
        fetchAll('vendors', `id, name, notes, ${CONTACT}, created_at`),
        fetchAll('parts', 'id, part_number, finish, notes, customer_price, vendor_price, usual_partner_id, customer_id, created_at'),
        fetchAll('jobs', 'id, job_number, customer_id, customer_po, partner_id, status, notes, customer_total, vendor_total, created_at, updated_at'),
        fetchAll('job_parts', 'id, job_id, part_id, quantity, customer_price, vendor_price, vendor_id, finish, hot, price_type, cost_type, vendor_lot_id, created_at'),
        fetchAll('job_vendor_lots', 'id, job_id, vendor_id, amount, note, created_at'),
        fetchAll('part_photos', 'id, part_id, storage_path, caption, is_main, created_at'),
        fetchAll('vendor_pos', 'id, po_number, job_id, vendor_id, total, created_at'),
        fetchAll('finishes', 'id, name, created_at'),
        supabase.from('app_settings').select('*').limit(1).then(check),
      ])
      customers.sort((a, b) => a.name.localeCompare(b.name))
      vendors.sort((a, b) => a.name.localeCompare(b.name))
      parts.sort((a, b) => a.part_number.localeCompare(b.part_number, undefined, { numeric: true }))
      photos.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      finishes.sort((a, b) => a.name.localeCompare(b.name))
      // Older lines without their own vendor fall back to the job's old "main partner"
      const jobPartner = Object.fromEntries(jobs.map(j => [j.id, j.partner_id]))
      lines.forEach(l => { l.vid = l.vendor_id || jobPartner[l.job_id] || null })
      setState({ customers, vendors, parts, jobs, lines, lots, photos, pos, finishes, settings: settingsRows[0] || {}, loaded: true, error: null })
    } catch (error) {
      setState(s => ({ ...s, loaded: true, error }))
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const value = useMemo(() => {
    const byId = arr => Object.fromEntries(arr.map(x => [x.id, x]))
    // Main photo per part: the one marked main, otherwise the first one added
    const mainPhotoByPart = {}
    state.photos.forEach(p => {
      if (!p.part_id) return
      const cur = mainPhotoByPart[p.part_id]
      if (!cur || (p.is_main && !cur.is_main)) mainPhotoByPart[p.part_id] = p
    })
    const hotJobs = new Set(state.lines.filter(l => l.hot).map(l => l.job_id))
    return {
      ...state,
      reload,
      customerById: byId(state.customers),
      vendorById: byId(state.vendors),
      partById: byId(state.parts),
      jobById: byId(state.jobs),
      lotById: byId(state.lots),
      mainPhotoByPart,
      hotJobs,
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
    check(await supabase.from('job_vendor_lots').update({ vendor_id: null }).eq('vendor_id', id))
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
  async deletePart(id, photos) {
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
    check(await supabase.from('job_vendor_lots').delete().eq('job_id', id))
    check(await supabase.from('jobs').delete().eq('id', id))
  },

  // Job totals are recalculated by the database whenever lines or vendor lots change.
  // Job line prices never change the part's own prices.
  async addLines(jobId, lines) {
    if (!lines.length) return
    check(await supabase.from('job_parts').insert(lines.map(l => ({ ...l, job_id: jobId }))))
  },
  async updateLine(id, fields) {
    check(await supabase.from('job_parts').update(fields).eq('id', id))
  },
  async deleteLine(id) {
    check(await supabase.from('job_parts').delete().eq('id', id))
  },

  /* vendor lots: one vendor charge covering several lines of a job */
  async saveLot(id, fields, lineIds, prevLineIds = []) {
    const row = clean(fields)
    const lot = check(id
      ? await supabase.from('job_vendor_lots').update(row).eq('id', id).select().single()
      : await supabase.from('job_vendor_lots').insert(row).select().single())
    for (const lid of prevLineIds.filter(x => !lineIds.includes(x))) {
      check(await supabase.from('job_parts').update({ cost_type: 'each', vendor_lot_id: null }).eq('id', lid))
    }
    for (const lid of lineIds) {
      check(await supabase.from('job_parts').update({ cost_type: 'group', vendor_lot_id: lot.id, vendor_id: row.vendor_id }).eq('id', lid))
    }
    return lot
  },
  async deleteLot(lot, lineIds) {
    for (const lid of lineIds) {
      check(await supabase.from('job_parts').update({ cost_type: 'each', vendor_lot_id: null }).eq('id', lid))
    }
    check(await supabase.from('job_vendor_lots').delete().eq('id', lot.id))
  },

  /* photos (parts only) */
  async uploadPhoto(file, partId) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `${partId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
    check(await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined }))
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
    return check(await supabase.from('part_photos').insert({ part_id: partId, storage_path: data.publicUrl }).select().single())
  },
  async updatePhoto(id, fields) {
    check(await supabase.from('part_photos').update(clean(fields)).eq('id', id))
  },
  async setMainPhoto(partId, photoId) {
    check(await supabase.from('part_photos').update({ is_main: false }).eq('part_id', partId))
    check(await supabase.from('part_photos').update({ is_main: true }).eq('id', photoId))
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

  /* finishes list (Settings) */
  async addFinish(name) {
    return check(await supabase.from('finishes').insert({ name: name.trim() }).select().single())
  },
  // Renaming also updates parts that use the old name. Past job lines keep what they were run with.
  async renameFinish(id, oldName, newName) {
    check(await supabase.from('finishes').update({ name: newName.trim() }).eq('id', id))
    check(await supabase.from('parts').update({ finish: newName.trim() }).eq('finish', oldName))
  },
  async deleteFinish(id) {
    check(await supabase.from('finishes').delete().eq('id', id))
  },

  /* settings and vendor POs */
  async saveSettings(fields) {
    check(await supabase.from('app_settings').update({ ...clean(fields), updated_at: new Date().toISOString() }).eq('id', 1))
  },
  async createVendorPo(fields) {
    return check(await supabase.from('vendor_pos').insert(fields).select().single())
  },
}
