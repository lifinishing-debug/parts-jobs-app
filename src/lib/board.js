import { partNo } from './partno'
// Shared helpers for the Parts Board and the driver view.
import { md } from './dates'

const lum = hex => {
  const h = (hex || '#ffffff').replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

// Colors for a stage card: dark text on light colors, white text on dark ones
export function stageLook(stage) {
  const color = stage?.color || '#ffffff'
  const light = lum(color) > 0.6
  const white = color.toLowerCase() === '#ffffff' || color.toLowerCase() === '#fff'
  return {
    bg: color,
    fg: light ? '#393a3d' : '#fff',
    border: white ? '#8d9096' : light ? '#c4c7cc' : color,
    style: stage?.dashed ? 'dashed' : 'solid',
    name: stage?.name || 'New',
  }
}

export const STOP = { bg: '#dcecf9', fg: '#1d3c55', border: '#a9cdea' }
export const PERSONAL = { bg: '#fde7d3', fg: '#6b3410', border: '#f4b183' }

export const finishShortOf = (finish, data) => {
  if (!finish) return ''
  return data.finishShort?.[finish.trim().toLowerCase()] || finish
}

export const dueOf = (line, job) => line?.due_date || job?.due_date || null

// "York: 114 CA 11/30 14448 PO 1002" like the old calendar entries (PO only on the office board)
export function partLabel(line, data, { withJob = true, withPo = false, withPart = true } = {}) {
  const job = data.jobById[line.job_id]
  const part = data.partById[line.part_id]
  const cust = data.customerById[job?.customer_id]
  const due = dueOf(line, job)
  const bits = [
    `${cust ? cust.short_name || cust.name : 'No customer'}:`,
    line.quantity?.toLocaleString(),
    withPart ? partNo(part) : '',
    finishShortOf(line.finish || part?.finish, data),
    due ? md(due) : '',
    withJob ? job?.job_number : '',
    withPo && line.vendor_po_id ? `PO ${data.pos?.find(p => p.id === line.vendor_po_id)?.po_number ?? ''}`.trim() : '',
  ]
  return bits.filter(Boolean).join(' ')
}

export const vendorShort = v => (v ? v.short_name || v.name : '')

// Google Calendar colors for stops and personal items
export const GCOLORS = [
  ['#d50000', 'Tomato'], ['#e67c73', 'Flamingo'], ['#f4511e', 'Tangerine'], ['#f6bf26', 'Banana'],
  ['#33b679', 'Sage'], ['#0b8043', 'Basil'], ['#039be5', 'Peacock'], ['#3f51b5', 'Blueberry'],
  ['#7986cb', 'Lavender'], ['#8e24aa', 'Grape'], ['#616161', 'Graphite'],
]
export const MAINT = { bg: '#e8eaed', fg: '#3c4043', border: '#9aa0a6' }

// Colors for a stop or personal item: its own color, or the default for its kind
export function entryLook(e) {
  if (e?.color) {
    const light = lum(e.color) > 0.62
    return { bg: e.color, fg: light ? '#202124' : '#fff', border: e.color }
  }
  return e?.kind === 'personal' ? PERSONAL : STOP
}

// Due dates: the customer's (Calendar cards always show this one) and the vendor's
export const custDueOf = (line, job) => line?.due_date || job?.due_date || null
export const vendDueOf = line => line?.vendor_due_date || null
