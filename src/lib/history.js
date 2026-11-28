// Every job line a part has ever been on, newest first, with its job attached.
export function partHistory(partId, { lines, jobById }) {
  return lines
    .filter(l => l.part_id === partId)
    .map(l => ({ ...l, job: jobById[l.job_id] }))
    .filter(l => l.job)
    .sort((a, b) => new Date(b.job.created_at) - new Date(a.job.created_at))
}

// Starting values for a new line of this part: last prices, vendor and finish used.
export function lineDefaults(part, data, jobPartnerId) {
  const hist = part ? partHistory(part.id, data) : []
  const last = hist[0]
  return {
    customer_price: last?.customer_price ?? part?.last_price ?? '',
    vendor_price: last?.vendor_price ?? '',
    vendor_id: jobPartnerId || last?.vid || part?.usual_partner_id || '',
    finish: part?.finish || last?.finish || '',
  }
}

export function partStats(hist) {
  const qty = hist.reduce((s, l) => s + (l.quantity || 0), 0)
  const rev = hist.reduce((s, l) => s + (l.quantity || 0) * (l.customer_price || 0), 0)
  const cost = hist.reduce((s, l) => s + (l.quantity || 0) * (l.vendor_price || 0), 0)
  const jobs = new Set(hist.map(l => l.job_id)).size
  return {
    qty, rev, cost, jobs,
    avgPrice: qty ? rev / qty : 0,
    avgCost: qty ? cost / qty : 0,
    openQty: hist.filter(l => l.job.status === 'open').reduce((s, l) => s + (l.quantity || 0), 0),
  }
}

export const finishesFrom = ({ parts, lines }) =>
  [...new Set([...parts.map(p => p.finish), ...lines.map(l => l.finish)].filter(Boolean))].sort()
