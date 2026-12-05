import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { shrinkPhoto } from './images'
import { supabase } from '../supabase'

const BUCKET = 'part-photos'

// Storage path inside the bucket, from a public URL
const storagePathOf = url => {
  if (!url) return null
  const marker = `/${BUCKET}/`
  const at = url.indexOf(marker)
  return at >= 0 ? decodeURIComponent(url.slice(at + marker.length).split('?')[0]) : null
}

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

const CONTACT = 'contact_name, phone, email, emails, address, city, state, zip'

const DataContext = createContext(null)

export function DataProvider({ children }) {
  const [state, setState] = useState({ customers: [], vendors: [], parts: [], jobs: [], lines: [], lots: [], photos: [], pos: [], finishes: [], materials: [], stages: [], bitems: [], bentries: [], bdays: [], maint: [], settings: {}, loaded: false, error: null })
  const [live, setLive] = useState('connecting')

  const reload = useCallback(async () => {
    try {
      const [customers, vendors, parts, jobs, lines, lots, photos, pos, finishes, stages, bitems, bentries, bdays, maint, settingsRows, materials] = await Promise.all([
        fetchAll('customers', `id, name, short_name, notes, terms_days, ${CONTACT}, created_at`),
        fetchAll('vendors', `id, name, short_name, notes, starred, ${CONTACT}, created_at`),
        fetchAll('parts', 'id, part_number, rev, finish, material, notes, customer_price, vendor_price, usual_partner_id, customer_id, created_at'),
        fetchAll('jobs', 'id, job_number, customer_id, customer_po, partner_id, status, notes, customer_total, vendor_total, due_date, paper_date, invoice_number, created_at, updated_at'),
        fetchAll('job_parts', 'id, job_id, part_id, quantity, customer_price, vendor_price, vendor_id, finish, hot, issue, price_type, cost_type, vendor_lot_id, vendor_po_id, due_date, vendor_due_date, created_at'),
        fetchAll('job_vendor_lots', 'id, job_id, vendor_id, amount, note, po_id, created_at'),
        fetchAll('part_photos', 'id, part_id, storage_path, thumb_path, caption, is_main, created_at'),
        fetchAll('vendor_pos', 'id, po_number, job_id, vendor_id, total, status, po_date, created_at'),
        fetchAll('finishes', 'id, name, short_name, created_at'),
        fetchAll('board_stages', 'id, key, name, color, dashed, sort, created_at'),
        fetchAll('board_items', 'id, job_part_id, stage_id, loc, vendor_id, day, slot, updated_at', 'updated_at'),
        fetchAll('board_entries', 'id, kind, vendor_id, label, day, slot, repeat, color, notes, repeat_interval, repeat_unit, repeat_end, skip_dates, created_at'),
        fetchAll('board_days', 'day, slots', 'day'),
        fetchAll('maintenance', 'id, done_on, item, work_done, cost, done_by, notes, next_due, next_done, created_at'),
        supabase.from('app_settings').select('*').limit(1).then(check),
        fetchAll('materials', 'id, name, created_at'),
      ])
      customers.sort((a, b) => a.name.localeCompare(b.name))
      // Starred vendors first (they're the ones on the calendar), then the rest A–Z
      vendors.sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0) || a.name.localeCompare(b.name))
      parts.sort((a, b) => a.part_number.localeCompare(b.part_number, undefined, { numeric: true }))
      photos.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      finishes.sort((a, b) => a.name.localeCompare(b.name))
      materials.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      maint.sort((a, b) => (b.done_on || '').localeCompare(a.done_on || '') || new Date(b.created_at) - new Date(a.created_at))
      stages.sort((a, b) => a.sort - b.sort || new Date(a.created_at) - new Date(b.created_at))
      // Older lines without their own vendor fall back to the job's old "main partner"
      const jobPartner = Object.fromEntries(jobs.map(j => [j.id, j.partner_id]))
      lines.forEach(l => { l.vid = l.vendor_id || jobPartner[l.job_id] || null })
      // Each line's share of its lot charge (same rule as the database): by normal vendor cost, or by pieces
      lots.forEach(lot => {
        const inLot = lines.filter(l => l.vendor_lot_id === lot.id)
        const w = inLot.reduce((s, l) => s + (l.quantity || 0) * (Number(l.vendor_price) || 0), 0)
        const q = inLot.reduce((s, l) => s + (l.quantity || 0), 0)
        inLot.forEach(l => { l.share = (Number(lot.amount) || 0) * (w > 0 ? ((l.quantity || 0) * (Number(l.vendor_price) || 0)) / w : q ? (l.quantity || 0) / q : 0) })
      })
      setState({ customers, vendors, parts, jobs, lines, lots, photos, pos, finishes, materials, stages, bitems, bentries, bdays, maint, settings: settingsRows[0] || {}, loaded: true, error: null })
    } catch (error) {
      setState(s => ({ ...s, loaded: true, error }))
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  // Live updates: when anything changes in the database (from this page, the driver, the office or
  // the photos page), every open page reloads within a moment. Also refresh when a page comes back
  // into view, and once a minute as a safety net in case the live connection drops.
  useEffect(() => {
    let t = null
    const soon = () => { clearTimeout(t); t = setTimeout(reload, 300) }
    let ch = null
    try {
      ch = supabase.channel('app-live')
        .on('postgres_changes', { event: '*', schema: 'public' }, soon)
        .subscribe(status => setLive(status === 'SUBSCRIBED' ? 'live' : status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'off' : 'connecting'))
    } catch { setLive('off') }
    const back = () => { if (document.visibilityState === 'visible') soon() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    const every = setInterval(() => { if (document.visibilityState === 'visible') reload() }, 60000)
    return () => {
      clearTimeout(t); clearInterval(every)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
      window.removeEventListener('online', back)
      if (ch) supabase.removeChannel(ch)
    }
  }, [reload])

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
      live,
      reload,
      customerById: byId(state.customers),
      vendorById: byId(state.vendors),
      partById: byId(state.parts),
      jobById: byId(state.jobs),
      lotById: byId(state.lots),
      lineById: byId(state.lines),
      stageById: byId(state.stages),
      stageByKey: Object.fromEntries(state.stages.filter(x => x.key).map(x => [x.key, x])),
      finishShort: Object.fromEntries(state.finishes.filter(f => f.short_name).map(f => [f.name.trim().toLowerCase(), f.short_name])),
      mainPhotoByPart,
      hotJobs,
    }
  }, [state, reload, live])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export const useData = () => useContext(DataContext)

/* ---------------- writes ---------------- */

const clean = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v]))

async function joinExistingCard(jobId, added) {
  if (!added.length) return
  const [{ data: job }, { data: all }] = await Promise.all([
    supabase.from('jobs').select('id, partner_id').eq('id', jobId).maybeSingle(),
    supabase.from('job_parts').select('id, vendor_id').eq('job_id', jobId),
  ])
  const vidOf = l => l.vendor_id || job?.partner_id || null
  const addedIds = added.map(a => a.id)
  const older = (all || []).filter(l => !addedIds.includes(l.id))
  if (!older.length) return
  const { data: items } = await supabase.from('board_items').select('*').in('job_part_id', older.map(l => l.id))
  for (const a of added) {
    const v = vidOf(a)
    const sameVendor = older.filter(l => vidOf(l) === v).map(l => l.id)
    const card = (items || []).filter(i => sameVendor.includes(i.job_part_id) && (i.loc === 'day' || i.loc === 'vendor'))
      .sort((x, y) => String(y.updated_at || '').localeCompare(String(x.updated_at || '')))[0]
    if (!card) continue
    await supabase.from('board_items').update({ loc: card.loc, day: card.day, vendor_id: card.vendor_id, slot: card.slot, updated_at: new Date().toISOString() }).eq('job_part_id', a.id)
  }
}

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

  async starVendor(id, starred) {
    check(await supabase.from('vendors').update({ starred }).eq('id', id))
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
    const res = await supabase.from('job_parts').insert(lines.map(l => ({ ...l, job_id: jobId }))).select('id, vendor_id')
    check(res)
    // A new line joins the job's card that is already on the calendar for the same vendor
    // (instead of starting a separate card in Unassigned). Best effort: never blocks adding the line.
    try { await joinExistingCard(jobId, res.data || []) } catch { /* the line still lands in Unassigned */ }
  },
  async updateLine(id, fields) {
    let before = null
    if ('vendor_id' in fields) before = (await supabase.from('job_parts').select('vendor_id').eq('id', id).maybeSingle()).data
    const res = await supabase.from('job_parts').update(fields).eq('id', id).select('id, job_id, vendor_id')
    check(res)
    // Switched to another vendor: join that vendor's card for this job, if it's already on the calendar
    if (before && (before.vendor_id || null) !== (fields.vendor_id || null) && res.data?.[0]) {
      try { await joinExistingCard(res.data[0].job_id, [res.data[0]]) } catch { /* stays where it was */ }
    }
  },
  async deleteLine(id) {
    check(await supabase.from('job_parts').delete().eq('id', id))
  },

  /* photos (parts only) */
  // Photos are shrunk in the browser first (WebP ~1600 px + ~400 px thumbnail); originals are not kept
  async uploadPhoto(file, partId) {
    const { main, thumb, ext } = await shrinkPhoto(file)
    const base = `${partId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const up = async (blob, path) => {
      check(await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000' }))
      return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
    }
    const storage_path = await up(main, `${base}.${ext}`)
    const thumb_path = await up(thumb, `${base}_t.${ext}`)
    return check(await supabase.from('part_photos').insert({ part_id: partId, storage_path, thumb_path }).select().single())
  },
  // One-time: shrink a photo saved before shrinking existed, then remove the big original
  async shrinkOldPhoto(photo) {
    const res = await fetch(photo.storage_path)
    if (!res.ok) throw new Error('Could not download the photo')
    const blob = await res.blob()
    const { main, thumb, ext } = await shrinkPhoto(new File([blob], photo.storage_path.split('/').pop() || 'photo', { type: blob.type }))
    const base = `${photo.part_id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const up = async (b, path) => {
      check(await supabase.storage.from(BUCKET).upload(path, b, { contentType: b.type, cacheControl: '31536000' }))
      return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
    }
    const storage_path = await up(main, `${base}.${ext}`)
    const thumb_path = await up(thumb, `${base}_t.${ext}`)
    check(await supabase.from('part_photos').update({ storage_path, thumb_path }).eq('id', photo.id))
    const old = storagePathOf(photo.storage_path)
    if (old) await supabase.storage.from(BUCKET).remove([old])
    return { before: blob.size, after: main.size + thumb.size }
  },
  async updatePhoto(id, fields) {
    check(await supabase.from('part_photos').update(clean(fields)).eq('id', id))
  },
  async setMainPhoto(partId, photoId) {
    check(await supabase.from('part_photos').update({ is_main: false }).eq('part_id', partId))
    check(await supabase.from('part_photos').update({ is_main: true }).eq('id', photoId))
  },
  async deletePhoto(photo) {
    const paths = [photo.storage_path, photo.thumb_path].map(storagePathOf).filter(Boolean)
    if (paths.length) check(await supabase.storage.from(BUCKET).remove(paths))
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

  /* Parts Board: separate from jobs (only HOT, on the job line, is shared) */
  async boardItem(id, fields) {
    check(await supabase.from('board_items').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id))
  },
  async boardEntry(id, fields) {
    return check(id
      ? await supabase.from('board_entries').update(fields).eq('id', id).select().single()
      : await supabase.from('board_entries').insert(fields).select().single())
  },
  async saveMaintenance(id, fields) {
    const row = clean(fields)
    return check(id
      ? await supabase.from('maintenance').update(row).eq('id', id).select().single()
      : await supabase.from('maintenance').insert(row).select().single())
  },
  async deleteMaintenance(id) {
    check(await supabase.from('maintenance').delete().eq('id', id))
  },
  async deleteBoardEntry(id) {
    check(await supabase.from('board_entries').delete().eq('id', id))
  },
  async setDaySlots(day, slots) {
    check(await supabase.from('board_days').upsert({ day, slots }))
  },
  // Many slot moves at once (when entries slide down to make room)
  async moveSlots(itemMoves, entryMoves) {
    for (const m of itemMoves) check(await supabase.from('board_items').update({ loc: 'day', day: m.day, slot: m.slot, vendor_id: null, updated_at: new Date().toISOString() }).eq('id', m.id))
    for (const m of entryMoves) check(await supabase.from('board_entries').update({ day: m.day, slot: m.slot }).eq('id', m.id))
  },
  async saveStage(id, fields) {
    return check(id
      ? await supabase.from('board_stages').update(fields).eq('id', id).select().single()
      : await supabase.from('board_stages').insert(fields).select().single())
  },
  async deleteStage(id) {
    check(await supabase.from('board_stages').delete().eq('id', id))
  },
  async setLineIssue(lineId, issue) {
    check(await supabase.from('job_parts').update({ issue }).eq('id', lineId))
  },
  /* materials list (Settings) */
  async addMaterial(name) {
    return check(await supabase.from('materials').insert({ name: name.trim() }).select().single())
  },
  async renameMaterial(id, oldName, newName) {
    check(await supabase.from('materials').update({ name: newName.trim() }).eq('id', id))
    check(await supabase.from('parts').update({ material: newName.trim() }).eq('material', oldName))
  },
  async deleteMaterial(id) {
    check(await supabase.from('materials').delete().eq('id', id))
  },
  async setLineHot(lineId, hot) {
    check(await supabase.from('job_parts').update({ hot }).eq('id', lineId))
  },
  async finishShort(id, short_name) {
    check(await supabase.from('finishes').update({ short_name: (short_name || '').trim() || null }).eq('id', id))
  },
  async customerShort(id, short_name) {
    check(await supabase.from('customers').update({ short_name: (short_name || '').trim() || null }).eq('id', id))
  },
  async vendorShort(id, short_name) {
    check(await supabase.from('vendors').update({ short_name: (short_name || '').trim() || null }).eq('id', id))
  },
  async setPaperDate(jobId, paper_date) {
    check(await supabase.from('jobs').update({ paper_date }).eq('id', jobId))
  },
  async setPoDate(poId, po_date) {
    check(await supabase.from('vendor_pos').update({ po_date }).eq('id', poId))
  },

  /* settings and vendor POs */
  // Shared notes between the office and the driver
  async saveNotes(text, by) {
    check(await supabase.from('app_settings').update({ shared_notes: text, shared_notes_at: new Date().toISOString(), shared_notes_by: by }).eq('id', 1))
  },
  async setInvoiceNumber(id, v) {
    check(await supabase.from('jobs').update({ invoice_number: v || null }).eq('id', id))
  },
  async saveSettings(fields) {
    check(await supabase.from('app_settings').update({ ...clean(fields), updated_at: new Date().toISOString() }).eq('id', 1))
  },
  /* vendor POs: lines from any jobs going to one vendor, with an optional lot charge */
  async createPo({ vendorId, lineIds, lot, total, snapshot, poDate }) {
    const po = check(await supabase.from('vendor_pos').insert({ vendor_id: vendorId, total, lines: snapshot, status: 'open', po_date: poDate || null }).select().single())
    if (lot) {
      const row = check(await supabase.from('job_vendor_lots').insert({ vendor_id: vendorId, amount: lot.amount, note: (lot.note || '').trim() || null, po_id: po.id }).select().single())
      check(await supabase.from('job_parts').update({ cost_type: 'group', vendor_lot_id: row.id }).in('id', lineIds))
    }
    check(await supabase.from('job_parts').update({ vendor_po_id: po.id }).in('id', lineIds))
    return po
  },
  async updateLot(lot, fields, poId, total) {
    check(await supabase.from('job_vendor_lots').update(clean(fields)).eq('id', lot.id))
    if (poId) check(await supabase.from('vendor_pos').update({ total }).eq('id', poId))
  },
  // Voiding frees the lines for a new PO and removes the lot charge (lines go back to their own Vendor Cost)
  async voidPo(po, lineIds, lot) {
    if (lot) {
      check(await supabase.from('job_parts').update({ cost_type: 'each', vendor_lot_id: null }).eq('vendor_lot_id', lot.id))
      check(await supabase.from('job_vendor_lots').delete().eq('id', lot.id))
    }
    if (lineIds.length) check(await supabase.from('job_parts').update({ vendor_po_id: null }).in('id', lineIds))
    check(await supabase.from('vendor_pos').update({ status: 'void' }).eq('id', po.id))
  },
}
