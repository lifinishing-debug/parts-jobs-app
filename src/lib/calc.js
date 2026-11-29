// Money for one job line. Must match the database function job_totals_for().

// Customer: "each" = qty × price, "lot" = price is the total for the line
export const custAmt = l => (l.price_type === 'lot' ? Number(l.customer_price) || 0 : (Number(l.quantity) || 0) * (Number(l.customer_price) || 0))

// Vendor: "each" = qty × cost, "lot" = cost is the total, "group" = covered by a vendor lot (counted on the lot)
export const vendAmt = l =>
  l.cost_type === 'group' ? 0 : l.cost_type === 'lot' ? Number(l.vendor_price) || 0 : (Number(l.quantity) || 0) * (Number(l.vendor_price) || 0)

export const lineMargin = l => custAmt(l) - vendAmt(l)
