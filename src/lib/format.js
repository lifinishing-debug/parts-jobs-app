export const money = n =>
  (Number(n) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export const money0 = n =>
  (Number(n) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

// Unit prices can have more than 2 decimals (e.g. $1.375 per piece)
export const unit = n => {
  const v = Number(n) || 0
  const decimals = Math.round(v * 100) === v * 100 ? 2 : 3
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: decimals })
}

export const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0)

export const dateFmt = d =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''

export const monthKey = d => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`
}

export const monthLabel = key => {
  const [y, m] = key.split('-')
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export const num = v => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

export const lineTotal = (qty, price) => (Number(qty) || 0) * (Number(price) || 0)

export const nextJobNumber = jobs => {
  const nums = jobs.map(j => j.job_number).filter(n => /^\d+$/.test(n || '')).map(Number)
  return nums.length ? String(Math.max(...nums) + 1) : ''
}

export const matches = (q, ...fields) => {
  const s = q.trim().toLowerCase()
  if (!s) return true
  return fields.filter(Boolean).join(' ').toLowerCase().includes(s)
}
