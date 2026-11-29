import { custAmt, vendAmt } from './calc'

// Every job line a part has ever been on, newest first, with its job attached.
export function partHistory(partId, { lines, jobById }) {
  return lines
    .filter(l => l.part_id === partId)
    .map(l => ({ ...l, job: jobById[l.job_id] }))
    .filter(l => l.job)
    .sort((a, b) => new Date(b.job.created_at) - new Date(a.job.created_at))
}

const filled = v => v !== null && v !== undefined && v !== ''

// Starting values for a new job line: the part's own prices, main vendor and finish.
// If the part has no price set yet, use what it was last run at (per-piece lines only).
export function lineDefaults(part, data) {
  const hist = part ? partHistory(part.id, data) : []
  const lastEachPrice = hist.find(l => l.price_type !== 'lot')
  const lastEachCost = hist.find(l => l.cost_type === 'each')
  return {
    customer_price: filled(part?.customer_price) ? part.customer_price : lastEachPrice?.customer_price ?? '',
    vendor_price: filled(part?.vendor_price) ? part.vendor_price : lastEachCost?.vendor_price ?? '',
    vendor_id: part?.usual_partner_id || hist[0]?.vid || '',
    finish: part?.finish || hist[0]?.finish || '',
  }
}

const range = vals => (vals.length ? { last: vals[0], low: Math.min(...vals), high: Math.max(...vals) } : null)

export function partStats(hist) {
  const eachP = hist.filter(l => l.price_type !== 'lot' && filled(l.customer_price))
  const eachC = hist.filter(l => l.cost_type === 'each' && filled(l.vendor_price))
  const qty = hist.reduce((s, l) => s + (l.quantity || 0), 0)
  const rev = hist.reduce((s, l) => s + custAmt(l), 0)
  const cost = hist.reduce((s, l) => s + vendAmt(l), 0)
  return {
    qty, rev, cost,
    jobs: new Set(hist.map(l => l.job_id)).size,
    openQty: hist.filter(l => l.job.status === 'open').reduce((s, l) => s + (l.quantity || 0), 0),
    price: range(eachP.map(l => Number(l.customer_price))),
    cost1: range(eachC.map(l => Number(l.vendor_price))),
    hasGroup: hist.some(l => l.cost_type === 'group'),
  }
}

export const finishesFrom = ({ parts, lines }) =>
  [...new Set([...parts.map(p => p.finish), ...lines.map(l => l.finish)].filter(Boolean).map(f => f.trim()))].sort((a, b) => a.localeCompare(b))
