import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import './App.css'

const STATUSES = [
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' }
]

function App() {
  const [view, setView] = useState('home')
  const [search, setSearch] = useState('')
  const [parts, setParts] = useState([])
  const [searchJobs, setSearchJobs] = useState([])
  const [searchCustomers, setSearchCustomers] = useState([])
  const [searchVendors, setSearchVendors] = useState([])
  const [loading, setLoading] = useState(false)
  const [selectedPart, setSelectedPart] = useState(null)
  const [history, setHistory] = useState([])
  const [photos, setPhotos] = useState([])
  const [selectedJob, setSelectedJob] = useState(null)
  const [jobParts, setJobParts] = useState([])
  const [jobs, setJobs] = useState([])
  const [statusFilter, setStatusFilter] = useState('all')
  const [newJobNumber, setNewJobNumber] = useState('')
  const [newCustomerPO, setNewCustomerPO] = useState('')
  const [customers, setCustomers] = useState([])
  const [vendors, setVendors] = useState([])
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [uploading, setUploading] = useState(false)
  const [showNewCustomer, setShowNewCustomer] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [profitData, setProfitData] = useState([])
  const [editingJobPart, setEditingJobPart] = useState(null)
  const [customerList, setCustomerList] = useState([])
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [customerJobs, setCustomerJobs] = useState([])
  const [vendorList, setVendorList] = useState([])
  const [selectedVendor, setSelectedVendor] = useState(null)
  const [vendorJobs, setVendorJobs] = useState([])
  const [selectedMonth, setSelectedMonth] = useState(null)
  const [monthJobs, setMonthJobs] = useState([])
  const [editingJobCustomer, setEditingJobCustomer] = useState(false)
  const [jobCustomerId, setJobCustomerId] = useState('')
  const [allCustomers, setAllCustomers] = useState([])
  const [allVendors, setAllVendors] = useState([])
  const [showAllPrints, setShowAllPrints] = useState(false)
  const [dashboardJobs, setDashboardJobs] = useState([])
  const [showStandaloneNewJob, setShowStandaloneNewJob] = useState(false)
  const [allParts, setAllParts] = useState([])
  const [newJobParts, setNewJobParts] = useState([{ partId: '', quantity: '1', customerPrice: '', vendorPrice: '', vendorId: '', finish: '' }])
  const [showNewPartForm, setShowNewPartForm] = useState(false)
  const [newPartNumber, setNewPartNumber] = useState('')
  const [newPartDescription, setNewPartDescription] = useState('')
  const [newPartFinish, setNewPartFinish] = useState('')
  const [newPartNotes, setNewPartNotes] = useState('')
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [showAddVendor, setShowAddVendor] = useState(false)
  const [addCustomerName, setAddCustomerName] = useState('')
  const [addVendorName, setAddVendorName] = useState('')
  const [existingFinishes, setExistingFinishes] = useState([])
  const [showNewFinish, setShowNewFinish] = useState(false)
  const [editingJobNumber, setEditingJobNumber] = useState(false)
  const [tempJobNumber, setTempJobNumber] = useState('')
  const [showAddPartToJob, setShowAddPartToJob] = useState(false)
  const [addPartId, setAddPartId] = useState('')
  const [addPartQty, setAddPartQty] = useState('1')
  const [addPartCustPrice, setAddPartCustPrice] = useState('')
  const [addPartVendPrice, setAddPartVendPrice] = useState('')
  const [addPartVendorId, setAddPartVendorId] = useState('')
  const [addPartFinish, setAddPartFinish] = useState('')
  const [showNewFinishOnJob, setShowNewFinishOnJob] = useState(false)

  const clearDetail = () => {
    setSelectedPart(null)
    setSelectedJob(null)
    setSelectedCustomer(null)
    setSelectedVendor(null)
    setSelectedMonth(null)
    setEditingJobPart(null)
    setEditingJobCustomer(false)
    setShowAllPrints(false)
    setEditingJobNumber(false)
    setShowAddPartToJob(false)
  }

  const goHome = () => {
    setView('home')
    setSearch('')
    clearDetail()
    setShowStandaloneNewJob(false)
    setShowNewPartForm(false)
    setShowAddCustomer(false)
    setShowAddVendor(false)
  }

  useEffect(() => {
    if (search.trim() === '') {
      setParts([])
      setSearchJobs([])
      setSearchCustomers([])
      setSearchVendors([])
      return
    }
    const fetchResults = async () => {
      setLoading(true)
      const term = search.trim()
      const [partsRes, jobsRes, customersRes, vendorsRes] = await Promise.all([
        supabase.from('parts').select('*').or(`part_number.ilike.%${term}%,description.ilike.%${term}%`).limit(10),
        supabase.from('jobs').select('id, job_number, customer_po, status, customers(name)').or(`job_number.ilike.%${term}%,customer_po.ilike.%${term}%`).limit(10),
        supabase.from('customers').select('id, name').ilike('name', `%${term}%`).limit(10),
        supabase.from('vendors').select('id, name').ilike('name', `%${term}%`).limit(10)
      ])
      setParts(partsRes.data || [])
      setSearchJobs(jobsRes.data || [])
      setSearchCustomers(customersRes.data || [])
      setSearchVendors(vendorsRes.data || [])
      setLoading(false)
    }
    const timeout = setTimeout(fetchResults, 300)
    return () => clearTimeout(timeout)
  }, [search])

  const loadDashboard = async () => {
    const { data } = await supabase.from('jobs').select('id, job_number, customer_po, status, customers(name)').eq('status', 'open').order('created_at', { ascending: false }).limit(10)
    setDashboardJobs(data || [])
  }

  useEffect(() => { if (view === 'home' && !search && !selectedJob && !selectedPart && !selectedCustomer && !selectedVendor && !selectedMonth) loadDashboard() }, [view, search, selectedJob, selectedPart, selectedCustomer, selectedVendor, selectedMonth])

  const loadJobs = async () => {
    let query = supabase.from('jobs').select('id, job_number, customer_po, status, created_at, customer_total, vendor_total, customers(name), customer_id').order('created_at', { ascending: false })
    if (statusFilter !== 'all') query = query.eq('status', statusFilter)
    const { data } = await query
    setJobs(data || [])
  }

  const loadProfit = async () => {
    const { data } = await supabase.from('jobs').select('created_at, customer_total, vendor_total, status').order('created_at', { ascending: false })
    if (!data) return
    const byMonth = {}
    data.forEach(job => {
      const key = new Date(job.created_at).toLocaleString('default', { month: 'long', year: 'numeric' })
      if (!byMonth[key]) byMonth[key] = { customer: 0, vendor: 0, count: 0 }
      byMonth[key].customer += job.customer_total || 0
      byMonth[key].vendor += job.vendor_total || 0
      byMonth[key].count += 1
    })
    setProfitData(Object.entries(byMonth).map(([month, vals]) => ({ month, ...vals, profit: vals.customer - vals.vendor })))
  }

  const loadMonthJobs = async (monthLabel) => {
    const { data } = await supabase.from('jobs').select('id, job_number, customer_po, status, created_at, customer_total, vendor_total, customers(name)').order('created_at', { ascending: false })
    if (!data) return
    setMonthJobs(data.filter(job => new Date(job.created_at).toLocaleString('default', { month: 'long', year: 'numeric' }) === monthLabel))
  }

  const loadCustomers = async () => {
    const { data } = await supabase.from('customers').select('id, name').order('name')
    setCustomerList(data || [])
    setAllCustomers(data || [])
  }

  const loadVendors = async () => {
    const { data } = await supabase.from('vendors').select('id, name').order('name')
    setVendorList(data || [])
    setAllVendors(data || [])
  }

  const loadFinishes = async () => {
    const { data: partFinishes } = await supabase.from('parts').select('finish').not('finish', 'is', null)
    const { data: jobFinishes } = await supabase.from('job_parts').select('finish').not('finish', 'is', null)
    const all = [...(partFinishes || []).map(p => p.finish), ...(jobFinishes || []).map(j => j.finish)].filter(Boolean)
    setExistingFinishes([...new Set(all)].sort())
  }

  const loadCustomerJobs = async (customerId) => {
    const { data } = await supabase.from('jobs').select('id, job_number, customer_po, status, created_at, customer_total, vendor_total').eq('customer_id', customerId).order('created_at', { ascending: false })
    setCustomerJobs(data || [])
  }

  const loadVendorJobs = async (vendorId) => {
    const { data } = await supabase.from('job_parts').select('jobs(id, job_number, customer_po, status, customers(name))').eq('vendor_id', vendorId)
    const jobs = (data || []).map(d => d.jobs).filter(Boolean)
    setVendorJobs(Array.from(new Map(jobs.map(j => [j.id, j])).values()))
  }

  useEffect(() => {
    if (view === 'jobs' && !selectedJob) loadJobs()
    if (view === 'profit' && !selectedMonth) loadProfit()
    if (view === 'customers' && !selectedCustomer) loadCustomers()
    if (view === 'vendors' && !selectedVendor) loadVendors()
    if (view === 'parts' && !selectedPart) loadFinishes()
  }, [view, statusFilter, selectedJob, selectedMonth, selectedCustomer, selectedVendor, selectedPart])

  useEffect(() => { if (selectedCustomer) loadCustomerJobs(selectedCustomer.id); else setCustomerJobs([]) }, [selectedCustomer])
  useEffect(() => { if (selectedVendor) loadVendorJobs(selectedVendor.id); else setVendorJobs([]) }, [selectedVendor])
  useEffect(() => { if (selectedMonth) loadMonthJobs(selectedMonth); else setMonthJobs([]) }, [selectedMonth])

  const loadHistory = async (partId) => {
    const { data } = await supabase.from('job_parts').select('quantity, customer_price, finish, jobs(id, job_number, customer_po, status, created_at, customers(name))').eq('part_id', partId).order('created_at', { foreignTable: 'jobs', ascending: false })
    setHistory(data || [])
  }

  const loadPhotos = async (partId) => {
    const { data } = await supabase.from('part_photos').select('*').eq('part_id', partId).order('created_at', { ascending: false })
    setPhotos(data || [])
  }

  const loadJobParts = async (jobId) => {
    const { data } = await supabase.from('job_parts').select('id, quantity, customer_price, vendor_price, vendor_id, finish, vendors(name), parts(part_number, description)').eq('job_id', jobId)
    setJobParts(data || [])
  }

  useEffect(() => { if (selectedPart) { loadHistory(selectedPart.id); loadPhotos(selectedPart.id) } else { setHistory([]); setPhotos([]) } }, [selectedPart])
  useEffect(() => { if (selectedJob) loadJobParts(selectedJob.id); else setJobParts([]) }, [selectedJob])

  const openStandaloneNewJob = async () => {
    const { data: cust } = await supabase.from('customers').select('id, name').order('name')
    const { data: vend } = await supabase.from('vendors').select('id, name').order('name')
    const { data: pts } = await supabase.from('parts').select('id, part_number, description, finish').order('part_number')
    setCustomers(cust || [])
    setVendors(vend || [])
    setAllParts(pts || [])
    setSelectedCustomerId(cust?.[0]?.id || '')
    setNewJobNumber('')
    setNewCustomerPO('')
    setNewJobParts([{ partId: '', quantity: '1', customerPrice: '', vendorPrice: '', vendorId: '', finish: '' }])
    loadFinishes()
    setShowStandaloneNewJob(true)
  }

  const openAddPartToJob = async () => {
    const { data: pts } = await supabase.from('parts').select('id, part_number, description, finish').order('part_number')
    const { data: vend } = await supabase.from('vendors').select('id, name').order('name')
    setAllParts(pts || [])
    setAllVendors(vend || [])
    setAddPartId(pts?.[0]?.id || '')
    setAddPartVendorId(vend?.[0]?.id || '')
    setAddPartQty('1')
    setAddPartCustPrice('')
    setAddPartVendPrice('')
    const lastFinish = pts?.[0]?.finish || ''
    setAddPartFinish(lastFinish)
    loadFinishes()
    setShowAddPartToJob(true)
  }

  const addPartToExistingJob = async () => {
    if (!addPartId || !selectedJob) return
    const qty = parseInt(addPartQty) || 1
    const custPrice = parseFloat(addPartCustPrice) || 0
    const vendPrice = parseFloat(addPartVendPrice) || 0
    await supabase.from('job_parts').insert({
      job_id: selectedJob.id,
      part_id: addPartId,
      quantity: qty,
      customer_price: custPrice,
      vendor_price: vendPrice,
      vendor_id: addPartVendorId || null,
      finish: addPartFinish || null
    })
    const newCustomerTotal = jobParts.reduce((sum, p) => sum + (p.quantity * (p.customer_price || 0)), 0) + (qty * custPrice)
    const newVendorTotal = jobParts.reduce((sum, p) => sum + (p.quantity * (p.vendor_price || 0)), 0) + (qty * vendPrice)
    await supabase.from('jobs').update({ customer_total: newCustomerTotal, vendor_total: newVendorTotal }).eq('id', selectedJob.id)
    setShowAddPartToJob(false)
    setShowNewFinishOnJob(false)
    loadJobParts(selectedJob.id)
    loadFinishes()
  }

  const addNewCustomer = async () => {
    if (!newCustomerName.trim()) return
    const { data, error } = await supabase.from('customers').insert({ name: newCustomerName.trim() }).select().single()
    if (!error && data) {
      setCustomers([...customers, data])
      setSelectedCustomerId(data.id)
      setNewCustomerName('')
      setShowNewCustomer(false)
    }
  }

  const addCustomerFromList = async () => {
    if (!addCustomerName.trim()) return
    const { error } = await supabase.from('customers').insert({ name: addCustomerName.trim() })
    if (error) { alert('Could not add customer'); return }
    setAddCustomerName('')
    setShowAddCustomer(false)
    loadCustomers()
  }

  const addVendorFromList = async () => {
    if (!addVendorName.trim()) return
    const { error } = await supabase.from('vendors').insert({ name: addVendorName.trim() })
    if (error) { alert('Could not add vendor'); return }
    setAddVendorName('')
    setShowAddVendor(false)
    loadVendors()
  }

  const createNewPart = async () => {
    if (!newPartNumber.trim()) return
    const { data, error } = await supabase.from('parts').insert({
      part_number: newPartNumber.trim(),
      description: newPartDescription.trim() || null,
      finish: newPartFinish.trim() || null,
      notes: newPartNotes.trim() || null
    }).select().single()
    if (error || !data) { alert('Could not create part'); return }
    setNewPartNumber('')
    setNewPartDescription('')
    setNewPartFinish('')
    setNewPartNotes('')
    setShowNewPartForm(false)
    setShowNewFinish(false)
    setSelectedPart(data)
    loadFinishes()
  }

  const updateStatus = async (newStatus) => {
    if (!selectedJob) return
    await supabase.from('jobs').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', selectedJob.id)
    setSelectedJob({ ...selectedJob, status: newStatus })
    if (view === 'jobs') loadJobs()
    loadDashboard()
  }

  const saveJobNumber = async () => {
    if (!tempJobNumber.trim()) return
    await supabase.from('jobs').update({ job_number: tempJobNumber.trim() }).eq('id', selectedJob.id)
    setSelectedJob({ ...selectedJob, job_number: tempJobNumber.trim() })
    setEditingJobNumber(false)
  }

  const deleteJob = async () => {
    if (!selectedJob || !confirm(`Delete Job ${selectedJob.job_number}?`)) return
    await supabase.from('job_parts').delete().eq('job_id', selectedJob.id)
    await supabase.from('jobs').delete().eq('id', selectedJob.id)
    setSelectedJob(null)
    if (view === 'jobs') loadJobs()
    loadDashboard()
  }

  const deleteCustomer = async () => {
    if (!selectedCustomer || !confirm(`Delete customer "${selectedCustomer.name}"?`)) return
    await supabase.from('jobs').update({ customer_id: null }).eq('customer_id', selectedCustomer.id)
    await supabase.from('customers').delete().eq('id', selectedCustomer.id)
    setSelectedCustomer(null)
    loadCustomers()
  }

  const deleteVendor = async () => {
    if (!selectedVendor || !confirm(`Delete vendor "${selectedVendor.name}"?`)) return
    await supabase.from('job_parts').update({ vendor_id: null }).eq('vendor_id', selectedVendor.id)
    await supabase.from('vendors').delete().eq('id', selectedVendor.id)
    setSelectedVendor(null)
    loadVendors()
  }

  const startEditJobCustomer = async () => {
    const { data } = await supabase.from('customers').select('id, name').order('name')
    setAllCustomers(data || [])
    setJobCustomerId(selectedJob.customer_id || '')
    setEditingJobCustomer(true)
  }

  const saveJobCustomer = async () => {
    await supabase.from('jobs').update({ customer_id: jobCustomerId || null }).eq('id', selectedJob.id)
    const cust = allCustomers.find(c => c.id === jobCustomerId)
    setSelectedJob({ ...selectedJob, customer_id: jobCustomerId || null, customers: cust ? { name: cust.name } : null })
    setEditingJobCustomer(false)
  }

  const saveJobPart = async () => {
    if (!editingJobPart) return
    const qty = parseInt(editingJobPart.quantity) || 1
    const custPrice = parseFloat(editingJobPart.customer_price) || 0
    const vendPrice = parseFloat(editingJobPart.vendor_price) || 0
    const vendorId = editingJobPart.vendor_id || null
    const finish = editingJobPart.finish || null
    await supabase.from('job_parts').update({ quantity: qty, customer_price: custPrice, vendor_price: vendPrice, vendor_id: vendorId, finish }).eq('id', editingJobPart.id)
    const updatedParts = jobParts.map(jp => jp.id === editingJobPart.id ? { ...jp, quantity: qty, customer_price: custPrice, vendor_price: vendPrice, vendor_id: vendorId, finish } : jp)
    const customerTotal = updatedParts.reduce((sum, p) => sum + (p.quantity * (p.customer_price || 0)), 0)
    const vendorTotal = updatedParts.reduce((sum, p) => sum + (p.quantity * (p.vendor_price || 0)), 0)
    await supabase.from('jobs').update({ customer_total: customerTotal, vendor_total: vendorTotal }).eq('id', selectedJob.id)
    setEditingJobPart(null)
    loadJobParts(selectedJob.id)
    loadFinishes()
  }

  const addPartLine = () => setNewJobParts([...newJobParts, { partId: '', quantity: '1', customerPrice: '', vendorPrice: '', vendorId: '', finish: '' }])
  const updatePartLine = (index, field, value) => {
    const updated = [...newJobParts]
    updated[index][field] = value
    setNewJobParts(updated)
  }
  const removePartLine = (index) => { if (newJobParts.length > 1) setNewJobParts(newJobParts.filter((_, i) => i !== index)) }

  const createStandaloneJob = async () => {
    if (!newJobNumber.trim()) return
    const validParts = newJobParts.filter(p => p.partId)
    if (validParts.length === 0) { alert('Add at least one part'); return }
    let customerTotal = 0, vendorTotal = 0
    validParts.forEach(p => {
      const qty = parseInt(p.quantity) || 1
      customerTotal += qty * (parseFloat(p.customerPrice) || 0)
      vendorTotal += qty * (parseFloat(p.vendorPrice) || 0)
    })
    const { data: newJob, error } = await supabase.from('jobs').insert({
      job_number: newJobNumber.trim(),
      customer_id: selectedCustomerId || null,
      status: 'open',
      customer_po: newCustomerPO.trim() || '',
      customer_total: customerTotal,
      vendor_total: vendorTotal
    }).select('id, job_number, customer_po, status, customers(name), customer_id').single()
    if (error || !newJob) { alert('Could not create job'); return }
    await supabase.from('job_parts').insert(validParts.map(p => ({
      job_id: newJob.id,
      part_id: p.partId,
      quantity: parseInt(p.quantity) || 1,
      customer_price: parseFloat(p.customerPrice) || 0,
      vendor_price: parseFloat(p.vendorPrice) || 0,
      vendor_id: p.vendorId || null,
      finish: p.finish || null
    })))
    setShowStandaloneNewJob(false)
    setNewJobNumber('')
    setNewCustomerPO('')
    setNewJobParts([{ partId: '', quantity: '1', customerPrice: '', vendorPrice: '', vendorId: '', finish: '' }])
    setSelectedJob(newJob)
    loadJobs()
    loadDashboard()
    loadFinishes()
  }

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !selectedPart) return
    setUploading(true)
    const fileName = `${selectedPart.id}/${Date.now()}.${file.name.split('.').pop()}`
    const { error: uploadError } = await supabase.storage.from('part-photos').upload(fileName, file)
    if (uploadError) { alert('Upload failed'); setUploading(false); return }
    const { data: urlData } = supabase.storage.from('part-photos').getPublicUrl(fileName)
    await supabase.from('part_photos').insert({ part_id: selectedPart.id, storage_path: urlData.publicUrl })
    loadPhotos(selectedPart.id)
    setUploading(false)
  }

  const deletePhoto = async (photo) => {
    if (!confirm('Delete this photo?')) return
    const path = new URL(photo.storage_path).pathname.split('/part-photos/')[1]
    if (path) await supabase.storage.from('part-photos').remove([path])
    await supabase.from('part_photos').delete().eq('id', photo.id)
    if (selectedPart) loadPhotos(selectedPart.id)
  }

  const Nav = () => (
    <header className="header">
      <div style={{ textAlign: 'center', marginBottom: 8 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }} style={{ fontSize: '1.5rem', fontWeight: 600, color: '#1a1a1a' }}>Long Island Finishing</a>
      </div>
      <nav className="nav">
        <a href="#" className={view === 'home' && !selectedJob && !selectedPart && !selectedCustomer && !selectedVendor && !selectedMonth ? 'active' : ''} onClick={(e) => { e.preventDefault(); goHome(); }}>Home</a>
        <a href="#" className={view === 'parts' && !selectedPart ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView('parts'); clearDetail(); setSearch(''); }}>Parts</a>
        <a href="#" className={view === 'jobs' && !selectedJob ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView('jobs'); clearDetail(); setSearch(''); }}>Jobs</a>
        <a href="#" className={view === 'customers' && !selectedCustomer ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView('customers'); clearDetail(); setSearch(''); }}>Customers</a>
        <a href="#" className={view === 'vendors' && !selectedVendor ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView('vendors'); clearDetail(); setSearch(''); }}>Vendors</a>
        <a href="#" className={view === 'profit' && !selectedMonth ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView('profit'); clearDetail(); setSearch(''); }}>Profit</a>
      </nav>
    </header>
  )

  const PrintSection = ({ title, showPrices, note }) => {
    const customerTotal = jobParts.reduce((sum, p) => sum + (p.quantity * (p.customer_price || 0)), 0)
    return (
      <div style={{ pageBreakAfter: 'always', marginBottom: 60 }}>
        <div style={{ textAlign: 'center', marginBottom: 30 }}>
          <h1 style={{ margin: 0 }}>Long Island Finishing</h1>
          <h2 style={{ margin: '8px 0 0 0', fontWeight: 400 }}>{title}</h2>
          <div style={{ marginTop: 8 }}>Job {selectedJob.job_number}</div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <div><strong>Customer:</strong> {selectedJob.customers?.name || '—'}</div>
          <div><strong>PO:</strong> {selectedJob.customer_po || '—'}</div>
          <div><strong>Date:</strong> {new Date().toLocaleDateString()}</div>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 20 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #000' }}>
              <th style={{ textAlign: 'left', padding: '8px 0' }}>Part</th>
              <th style={{ textAlign: 'left', padding: '8px 0' }}>Description</th>
              <th style={{ textAlign: 'left', padding: '8px 0' }}>Finish</th>
              <th style={{ textAlign: 'right', padding: '8px 0' }}>Qty</th>
              {showPrices && <th style={{ textAlign: 'right', padding: '8px 0' }}>Price</th>}
              {showPrices && <th style={{ textAlign: 'right', padding: '8px 0' }}>Total</th>}
            </tr>
          </thead>
          <tbody>
            {jobParts.map(jp => (
              <tr key={jp.id} style={{ borderBottom: '1px solid #ddd' }}>
                <td style={{ padding: '8px 0' }}>{jp.parts?.part_number}</td>
                <td style={{ padding: '8px 0' }}>{jp.parts?.description}</td>
                <td style={{ padding: '8px 0' }}>{jp.finish || '—'}</td>
                <td style={{ textAlign: 'right', padding: '8px 0' }}>{jp.quantity}</td>
                {showPrices && <td style={{ textAlign: 'right', padding: '8px 0' }}>${jp.customer_price}</td>}
                {showPrices && <td style={{ textAlign: 'right', padding: '8px 0' }}>${(jp.quantity * jp.customer_price).toFixed(2)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {showPrices && <div style={{ textAlign: 'right', fontSize: '1.1rem' }}>Total: ${customerTotal.toFixed(2)}</div>}
        {note && <div style={{ marginTop: 30, textAlign: 'center' }}>{note}</div>}
      </div>
    )
  }

  if (showAllPrints && selectedJob) {
    return (
      <div style={{ maxWidth: '800px', margin: '40px auto', padding: '40px', fontFamily: 'system-ui, sans-serif' }}>
        <PrintSection title="Packing List" showPrices={false} />
        <PrintSection title="Certificate" showPrices={false} note="This certifies that the above parts have been processed according to specifications." />
        <PrintSection title="Invoice" showPrices={true} />
        <div style={{ marginTop: 40, textAlign: 'center' }}>
          <button className="btn btn-primary" onClick={() => window.print()}>Print All</button>
          <button className="btn" style={{ marginLeft: 12 }} onClick={() => setShowAllPrints(false)}>Close</button>
        </div>
      </div>
    )
  }

  if (selectedJob) {
    const isOpen = selectedJob.status === 'open'
    const customerTotal = jobParts.reduce((sum, p) => sum + (p.quantity * (p.customer_price || 0)), 0)
    const vendorTotal = jobParts.reduce((sum, p) => sum + (p.quantity * (p.vendor_price || 0)), 0)
    const profit = customerTotal - vendorTotal
    const profitPct = customerTotal > 0 ? Math.round((profit / customerTotal) * 100) : 0

    return (
      <div className="container">
        <Nav />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {editingJobNumber ? (
                <>
                  <input value={tempJobNumber} onChange={e => setTempJobNumber(e.target.value)} style={{ fontSize: '1.5rem', fontWeight: 600, padding: '4px 8px', width: 150 }} />
                  <button className="btn btn-primary" style={{ padding: '4px 10px' }} onClick={saveJobNumber}>Save</button>
                  <button className="btn" style={{ padding: '4px 10px' }} onClick={() => setEditingJobNumber(false)}>Cancel</button>
                </>
              ) : (
                <>
                  <h1 style={{ margin: 0 }}>Job {selectedJob.job_number}</h1>
                  <button className="btn" style={{ padding: '2px 8px', fontSize: '0.8rem' }} onClick={() => { setTempJobNumber(selectedJob.job_number); setEditingJobNumber(true); }}>Edit</button>
                </>
              )}
            </div>
            <div style={{ marginTop: 10, color: '#374151' }}>
              <div style={{ marginBottom: 6 }}>
                <strong>Customer:</strong>{' '}
                {editingJobCustomer ? (
                  <span>
                    <select value={jobCustomerId} onChange={e => setJobCustomerId(e.target.value)} style={{ padding: 4 }}>
                      <option value="">— None —</option>
                      {allCustomers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button className="btn" style={{ marginLeft: 8, padding: '4px 10px' }} onClick={saveJobCustomer}>Save</button>
                    <button className="btn" style={{ marginLeft: 4, padding: '4px 10px' }} onClick={() => setEditingJobCustomer(false)}>Cancel</button>
                  </span>
                ) : (
                  <span>
                    {selectedJob.customers?.name || 'None'}{' '}
                    <button className="btn" style={{ marginLeft: 8, padding: '2px 8px', fontSize: '0.8rem' }} onClick={startEditJobCustomer}>Change</button>
                  </span>
                )}
              </div>
              <div style={{ marginTop: 4, color: '#6b7280' }}>PO {selectedJob.customer_po || '—'}</div>
            </div>
          </div>
          <button className="btn btn-danger" onClick={deleteJob}>Delete</button>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 28 }}>
          <div className={`status-pill ${isOpen ? 'active' : 'inactive'}`} onClick={() => updateStatus('open')} style={{ fontWeight: isOpen ? 600 : 400 }}>Open</div>
          <div className={`status-pill ${!isOpen ? 'active' : 'inactive'}`} onClick={() => updateStatus('closed')} style={{ fontWeight: !isOpen ? 600 : 400 }}>Closed</div>
        </div>
        <div className="section-title">Parts</div>
        {jobParts.map(jp => (
          <div key={jp.id} className="card">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{jp.parts?.part_number} — {jp.parts?.description}</div>
            {editingJobPart?.id === jp.id ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input type="number" value={editingJobPart.quantity} onChange={e => setEditingJobPart({ ...editingJobPart, quantity: e.target.value })} style={{ width: 60, padding: 6 }} />
                <input type="number" step="0.01" value={editingJobPart.customer_price} onChange={e => setEditingJobPart({ ...editingJobPart, customer_price: e.target.value })} style={{ width: 80, padding: 6 }} />
                <input type="number" step="0.01" value={editingJobPart.vendor_price} onChange={e => setEditingJobPart({ ...editingJobPart, vendor_price: e.target.value })} style={{ width: 80, padding: 6 }} />
                <select value={editingJobPart.vendor_id || ''} onChange={e => setEditingJobPart({ ...editingJobPart, vendor_id: e.target.value })} style={{ padding: 6 }}>
                  <option value="">— Vendor —</option>
                  {allVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
                <select value={editingJobPart.finish || ''} onChange={e => setEditingJobPart({ ...editingJobPart, finish: e.target.value })} style={{ padding: 6 }}>
                  <option value="">— Finish —</option>
                  {existingFinishes.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
                <button className="btn btn-primary" onClick={saveJobPart}>Save</button>
                <button className="btn" onClick={() => setEditingJobPart(null)}>Cancel</button>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#6b7280' }}>Qty {jp.quantity} · Finish {jp.finish || '—'} · Customer ${jp.customer_price} · Vendor ${jp.vendor_price} · {jp.vendors?.name || 'No vendor'}</span>
                <button className="btn" onClick={async () => { const { data } = await supabase.from('vendors').select('id, name').order('name'); setAllVendors(data || []); loadFinishes(); setEditingJobPart({ ...jp }) }}>Edit</button>
              </div>
            )}
          </div>
        ))}
        {showAddPartToJob ? (
          <div className="card" style={{ padding: 16, marginTop: 12 }}>
            <div className="form-group">
              <label>Part</label>
              <select value={addPartId} onChange={e => {
                setAddPartId(e.target.value)
                const part = allParts.find(p => p.id === e.target.value)
                setAddPartFinish(part?.finish || '')
              }}>
                <option value="">— Select part —</option>
                {allParts.map(p => <option key={p.id} value={p.id}>{p.part_number} — {p.description}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Finish</label>
              {!showNewFinishOnJob ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <select value={addPartFinish} onChange={e => setAddPartFinish(e.target.value)} style={{ flex: 1 }}>
                    <option value="">— Select finish —</option>
                    {existingFinishes.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <button className="btn" onClick={() => { setShowNewFinishOnJob(true); setAddPartFinish(''); }}>+ New</button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={addPartFinish} onChange={e => setAddPartFinish(e.target.value)} placeholder="New finish" style={{ flex: 1 }} />
                  <button className="btn" onClick={() => setShowNewFinishOnJob(false)}>Cancel</button>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div className="form-group" style={{ flex: 1 }}><label>Qty</label><input type="number" value={addPartQty} onChange={e => setAddPartQty(e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Customer $</label><input type="number" step="0.01" value={addPartCustPrice} onChange={e => setAddPartCustPrice(e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Vendor $</label><input type="number" step="0.01" value={addPartVendPrice} onChange={e => setAddPartVendPrice(e.target.value)} /></div>
            </div>
            <div className="form-group">
              <label>Vendor</label>
              <select value={addPartVendorId} onChange={e => setAddPartVendorId(e.target.value)}>
                <option value="">— None —</option>
                {allVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" onClick={addPartToExistingJob} disabled={!addPartId}>Add Part</button>
              <button className="btn" onClick={() => { setShowAddPartToJob(false); setShowNewFinishOnJob(false); }}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="btn" onClick={openAddPartToJob} style={{ marginTop: 12 }}>+ Add Part</button>
        )}
        {jobParts.length > 0 && <div className="profit-box">Customer ${customerTotal.toFixed(2)} · Vendor ${vendorTotal.toFixed(2)} · <strong>Profit ${profit.toFixed(2)} ({profitPct}%)</strong></div>}
        <div style={{ marginTop: 32 }}>
          <button className="btn btn-primary" onClick={() => setShowAllPrints(true)}>Print Documents</button>
        </div>
      </div>
    )
  }

  if (selectedMonth) {
    return (
      <div className="container">
        <Nav />
        <button className="btn" onClick={() => setSelectedMonth(null)}>← Back</button>
        <h1 style={{ marginTop: 20 }}>{selectedMonth}</h1>
        {monthJobs.map(job => <div key={job.id} className="card clickable" onClick={() => setSelectedJob(job)}><strong>Job {job.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{job.customers?.name} · {STATUSES.find(s => s.key === job.status)?.label}</div></div>)}
      </div>
    )
  }

  if (selectedVendor) {
    return (
      <div className="container">
        <Nav />
        <button className="btn" onClick={() => setSelectedVendor(null)}>← Back</button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 20 }}>
          <h1 style={{ margin: 0 }}>{selectedVendor.name}</h1>
          <button className="btn btn-danger" onClick={deleteVendor}>Delete</button>
        </div>
        <div className="section-title">Jobs</div>
        {vendorJobs.length === 0 ? <p style={{ color: '#6b7280' }}>No jobs yet.</p> : vendorJobs.map(job => <div key={job.id} className="card clickable" onClick={() => setSelectedJob(job)}><strong>Job {job.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{job.customers?.name || 'No customer'} · {STATUSES.find(s => s.key === job.status)?.label}</div></div>)}
      </div>
    )
  }

  if (selectedCustomer) {
    return (
      <div className="container">
        <Nav />
        <button className="btn" onClick={() => setSelectedCustomer(null)}>← Back</button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 20 }}>
          <h1 style={{ margin: 0 }}>{selectedCustomer.name}</h1>
          <button className="btn btn-danger" onClick={deleteCustomer}>Delete</button>
        </div>
        <div className="section-title">Jobs</div>
        {customerJobs.length === 0 ? <p style={{ color: '#6b7280' }}>No jobs yet.</p> : customerJobs.map(job => <div key={job.id} className="card clickable" onClick={() => setSelectedJob(job)}><strong>Job {job.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{STATUSES.find(s => s.key === job.status)?.label}</div></div>)}
      </div>
    )
  }

  if (selectedPart) {
    return (
      <div className="container">
        <Nav />
        <button className="btn" onClick={() => setSelectedPart(null)}>← Back</button>
        <h1 style={{ marginTop: 20, marginBottom: 4 }}>{selectedPart.part_number}</h1>
        <p style={{ color: '#4b5563', marginTop: 0 }}>{selectedPart.description || 'No description'}</p>
        <div style={{ marginTop: 16, color: '#374151' }}>
          {selectedPart.finish && <div>Last finish: {selectedPart.finish}</div>}
          {selectedPart.notes && <div>Notes: {selectedPart.notes}</div>}
        </div>
        <div className="section-title">Photos</div>
        <div className="photo-grid">
          {photos.map(photo => <div key={photo.id} className="photo-item"><img src={photo.storage_path} alt="" /><button className="photo-delete" onClick={() => deletePhoto(photo)}>×</button></div>)}
        </div>
        <label style={{ display: 'inline-block', marginTop: 12, color: '#1a1a1a', cursor: 'pointer', textDecoration: 'underline' }}>
          {uploading ? 'Uploading...' : '+ Add photo'}
          <input type="file" accept="image/*" onChange={uploadPhoto} disabled={uploading} style={{ display: 'none' }} />
        </label>
        <div className="section-title">History</div>
        {history.length === 0 ? <p style={{ color: '#6b7280' }}>No past jobs yet.</p> : history.map((item, i) => <div key={i} className="card clickable" onClick={() => setSelectedJob(item.jobs)}><strong>Job {item.jobs?.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{item.jobs?.customers?.name} · Qty {item.quantity} · Finish {item.finish || '—'} · ${item.customer_price} · {STATUSES.find(s => s.key === item.jobs?.status)?.label}</div></div>)}
      </div>
    )
  }

  return (
    <div className="container">
      <Nav />
      <div style={{ marginBottom: 20 }}>
        <input className="search-input" placeholder="Search parts, jobs, customers, or vendors" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      {search ? (
        <>
          {loading && <p style={{ color: '#6b7280' }}>Searching...</p>}
          {!loading && parts.length === 0 && searchJobs.length === 0 && searchCustomers.length === 0 && searchVendors.length === 0 && <p style={{ color: '#6b7280' }}>No results for "{search}"</p>}
          {parts.length > 0 && <><div className="section-title">Parts</div>{parts.map(p => <div key={p.id} className="card clickable" onClick={() => { setSelectedPart(p); setSearch(''); }}><strong>{p.part_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{p.description || 'No description'}</div></div>)}</>}
          {searchJobs.length > 0 && <><div className="section-title">Jobs</div>{searchJobs.map(j => <div key={j.id} className="card clickable" onClick={() => { setSelectedJob(j); setSearch(''); }}><strong>Job {j.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>PO {j.customer_po || '—'} · {j.customers?.name}</div></div>)}</>}
          {searchCustomers.length > 0 && <><div className="section-title">Customers</div>{searchCustomers.map(c => <div key={c.id} className="card clickable" onClick={() => { setSelectedCustomer(c); setSearch(''); }}><strong>{c.name}</strong></div>)}</>}
          {searchVendors.length > 0 && <><div className="section-title">Vendors</div>{searchVendors.map(v => <div key={v.id} className="card clickable" onClick={() => { setSelectedVendor(v); setSearch(''); }}><strong>{v.name}</strong></div>)}</>}
        </>
      ) : (
        <>
          {view === 'home' && (
            <>
              <div className="section-title">Active Jobs</div>
              {dashboardJobs.length === 0 ? <p style={{ color: '#6b7280' }}>No active jobs.</p> : dashboardJobs.map(job => <div key={job.id} className="card clickable" onClick={() => setSelectedJob(job)} style={{ display: 'flex', justifyContent: 'space-between' }}><div><strong>Job {job.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{job.customers?.name || 'No customer'}</div></div><span style={{ fontWeight: 500 }}>{STATUSES.find(s => s.key === job.status)?.label}</span></div>)}
            </>
          )}
          {view === 'parts' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>Parts</h2>
                <button className="btn btn-primary" onClick={() => { setShowNewPartForm(true); loadFinishes(); }}>Add Part</button>
              </div>
              {showNewPartForm && (
                <div className="card" style={{ padding: 20, marginTop: 16 }}>
                  <div className="form-group"><label>Part number</label><input value={newPartNumber} onChange={e => setNewPartNumber(e.target.value)} placeholder="e.g. ABC-123" /></div>
                  <div className="form-group"><label>Description</label><input value={newPartDescription} onChange={e => setNewPartDescription(e.target.value)} /></div>
                  <div className="form-group">
                    <label>Finish</label>
                    {!showNewFinish ? (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <select value={newPartFinish} onChange={e => setNewPartFinish(e.target.value)} style={{ flex: 1 }}>
                          <option value="">— Select finish —</option>
                          {existingFinishes.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                        <button className="btn" onClick={() => { setShowNewFinish(true); setNewPartFinish(''); }}>+ New</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input value={newPartFinish} onChange={e => setNewPartFinish(e.target.value)} placeholder="New finish" style={{ flex: 1 }} />
                        <button className="btn" onClick={() => setShowNewFinish(false)}>Cancel</button>
                      </div>
                    )}
                  </div>
                  <div className="form-group"><label>Notes</label><input value={newPartNotes} onChange={e => setNewPartNotes(e.target.value)} /></div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-primary" onClick={createNewPart} disabled={!newPartNumber.trim()}>Save Part</button>
                    <button className="btn" onClick={() => { setShowNewPartForm(false); setShowNewFinish(false); }}>Cancel</button>
                  </div>
                </div>
              )}
              <p style={{ color: '#6b7280', marginTop: 20 }}>Use the search bar above to find a part.</p>
            </>
          )}
          {view === 'jobs' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>Jobs</h2>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db' }}>
                    <option value="all">All</option>
                    {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                  <button className="btn btn-primary" onClick={openStandaloneNewJob}>New Job</button>
                </div>
              </div>
              {showStandaloneNewJob && (
                <div className="card" style={{ padding: 20, marginTop: 16 }}>
                  <div className="form-group"><label>Job number</label><input value={newJobNumber} onChange={e => setNewJobNumber(e.target.value)} /></div>
                  <div className="form-group"><label>Customer PO</label><input value={newCustomerPO} onChange={e => setNewCustomerPO(e.target.value)} /></div>
                  <div className="form-group">
                    <label>Customer</label>
                    {!showNewCustomer ? (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <select value={selectedCustomerId} onChange={e => setSelectedCustomerId(e.target.value)} style={{ flex: 1 }}>
                          <option value="">— None —</option>
                          {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        <button className="btn" onClick={() => setShowNewCustomer(true)}>+ New</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)} placeholder="Name" style={{ flex: 1 }} />
                        <button className="btn btn-primary" onClick={addNewCustomer}>Add</button>
                        <button className="btn" onClick={() => setShowNewCustomer(false)}>Cancel</button>
                      </div>
                    )}
                  </div>
                  <div className="section-title" style={{ marginTop: 16 }}>Parts</div>
                  {newJobParts.map((line, index) => (
                    <div key={index} style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 12, marginBottom: 10, background: '#fafafa' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <strong>Part {index + 1}</strong>
                        {newJobParts.length > 1 && <button className="btn" style={{ padding: '2px 8px', fontSize: '0.8rem' }} onClick={() => removePartLine(index)}>Remove</button>}
                      </div>
                      <div className="form-group">
                        <label>Part</label>
                        <select value={line.partId} onChange={e => {
                          updatePartLine(index, 'partId', e.target.value)
                          const part = allParts.find(p => p.id === e.target.value)
                          updatePartLine(index, 'finish', part?.finish || '')
                        }}>
                          <option value="">— Select part —</option>
                          {allParts.map(p => <option key={p.id} value={p.id}>{p.part_number} — {p.description}</option>)}
                        </select>
                      </div>
                      <div className="form-group">
                        <label>Finish</label>
                        <select value={line.finish} onChange={e => updatePartLine(index, 'finish', e.target.value)}>
                          <option value="">— Select finish —</option>
                          {existingFinishes.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <div className="form-group" style={{ flex: 1 }}><label>Qty</label><input type="number" value={line.quantity} onChange={e => updatePartLine(index, 'quantity', e.target.value)} /></div>
                        <div className="form-group" style={{ flex: 1 }}><label>Customer $</label><input type="number" step="0.01" value={line.customerPrice} onChange={e => updatePartLine(index, 'customerPrice', e.target.value)} /></div>
                        <div className="form-group" style={{ flex: 1 }}><label>Vendor $</label><input type="number" step="0.01" value={line.vendorPrice} onChange={e => updatePartLine(index, 'vendorPrice', e.target.value)} /></div>
                      </div>
                      <div className="form-group">
                        <label>Vendor</label>
                        <select value={line.vendorId} onChange={e => updatePartLine(index, 'vendorId', e.target.value)}>
                          <option value="">— None —</option>
                          {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                  <button className="btn" onClick={addPartLine} style={{ marginBottom: 16 }}>+ Add another part</button>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-primary" onClick={createStandaloneJob} disabled={!newJobNumber.trim()}>Create Job</button>
                    <button className="btn" onClick={() => setShowStandaloneNewJob(false)}>Cancel</button>
                  </div>
                </div>
              )}
              <div style={{ marginTop: 16 }}>{jobs.map(job => <div key={job.id} className="card clickable" onClick={() => setSelectedJob(job)} style={{ display: 'flex', justifyContent: 'space-between' }}><div><strong>Job {job.job_number}</strong><div style={{ color: '#6b7280', marginTop: 4 }}>{job.customers?.name} · PO {job.customer_po || '—'}</div></div><span>{STATUSES.find(s => s.key === job.status)?.label}</span></div>)}</div>
            </>
          )}
          {view === 'customers' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>Customers</h2>
                <button className="btn btn-primary" onClick={() => setShowAddCustomer(true)}>Add Customer</button>
              </div>
              {showAddCustomer && (
                <div className="card" style={{ padding: 16, marginTop: 16 }}>
                  <div className="form-group"><label>Customer name</label><input value={addCustomerName} onChange={e => setAddCustomerName(e.target.value)} /></div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-primary" onClick={addCustomerFromList} disabled={!addCustomerName.trim()}>Save</button>
                    <button className="btn" onClick={() => setShowAddCustomer(false)}>Cancel</button>
                  </div>
                </div>
              )}
              <div style={{ marginTop: 16 }}>{customerList.map(c => <div key={c.id} className="card clickable" onClick={() => setSelectedCustomer(c)}><strong>{c.name}</strong></div>)}</div>
            </>
          )}
          {view === 'vendors' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>Vendors</h2>
                <button className="btn btn-primary" onClick={() => setShowAddVendor(true)}>Add Vendor</button>
              </div>
              {showAddVendor && (
                <div className="card" style={{ padding: 16, marginTop: 16 }}>
                  <div className="form-group"><label>Vendor name</label><input value={addVendorName} onChange={e => setAddVendorName(e.target.value)} /></div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-primary" onClick={addVendorFromList} disabled={!addVendorName.trim()}>Save</button>
                    <button className="btn" onClick={() => setShowAddVendor(false)}>Cancel</button>
                  </div>
                </div>
              )}
              <div style={{ marginTop: 16 }}>{vendorList.map(v => <div key={v.id} className="card clickable" onClick={() => setSelectedVendor(v)}><strong>{v.name}</strong></div>)}</div>
            </>
          )}
          {view === 'profit' && <><h2 style={{ marginTop: 0 }}>Monthly Profit</h2>{profitData.map((row, i) => <div key={i} className="card clickable" onClick={() => setSelectedMonth(row.month)}><div style={{ fontWeight: 600 }}>{row.month}</div><div style={{ color: '#6b7280', marginTop: 4 }}>{row.count} jobs · Customer ${row.customer.toFixed(2)} · Vendor ${row.vendor.toFixed(2)} · <strong>Profit ${row.profit.toFixed(2)}</strong></div></div>)}</>}
        </>
      )}
    </div>
  )
}

export default App
