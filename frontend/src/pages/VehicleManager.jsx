import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, CarFront, Fuel, Gauge, Plus, Trash2, UsersRound, X } from 'lucide-react'

const emptyVehicle = {
  name: '', brand: '', model: '', registration_number: '', category: 'car',
  daily_price: '', pricing_unit: 'day', fuel_type: '', transmission: '',
  seating_capacity: '', description: '', is_available: true,
  specifications: '{\n  "seats": 5,\n  "transmission": "Automatic"\n}', is_active: true,
}

function ImagePreviews({ files }) {
  const [previews, setPreviews] = useState([])

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file))
    let active = true
    queueMicrotask(() => { if (active) setPreviews(urls) })
    return () => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [files])

  if (!previews.length) return null
  return <div className="vehicle-image-previews" aria-label="Selected image previews">
    {previews.map((url, index) => <img key={url} src={url} alt={`Selected vehicle image ${index + 1}`} />)}
  </div>
}

function vehicleError(data) {
  return data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The vehicle could not be saved.'
}

export default function VehicleManager({ accessToken, navigate, initialMode = 'manage', onBack }) {
  const [vehicles, setVehicles] = useState([])
  const [form, setForm] = useState(emptyVehicle)
  const [imageFiles, setImageFiles] = useState([])
  const [imageInputKey, setImageInputKey] = useState(0)
  const [clearImages, setClearImages] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editorOpen, setEditorOpen] = useState(initialMode === 'add')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mutationInFlight = useRef(false)

  const editingVehicle = vehicles.find((vehicle) => vehicle.id === editingId)

  const loadVehicles = useCallback(async () => {
    try {
      const response = await fetch('/api/vehicles/mine/', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(vehicleError(data))
      setVehicles(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => { void Promise.resolve().then(loadVehicles) }, [loadVehicles])

  function updateField(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  function startEdit(vehicle) {
    setEditingId(vehicle.id)
    setEditorOpen(true)
    setDeleteTarget(null)
    setImageFiles([])
    setClearImages(false)
    setForm({
      name: vehicle.name,
      brand: vehicle.brand,
      model: vehicle.model || '',
      registration_number: vehicle.registration_number || '',
      category: vehicle.category,
      daily_price: vehicle.daily_price,
      pricing_unit: vehicle.pricing_unit || 'day',
      fuel_type: vehicle.fuel_type || '',
      transmission: vehicle.transmission || '',
      seating_capacity: vehicle.seating_capacity || '',
      is_available: vehicle.is_available ?? true,
      description: vehicle.description,
      specifications: JSON.stringify(vehicle.specifications || {}, null, 2),
      is_active: vehicle.is_active,
    })
    setNotice('')
    setError('')
  }

  function cancelEdit() {
    setEditorOpen(false)
    setEditingId(null)
    setImageFiles([])
    setClearImages(false)
    setForm(emptyVehicle)
    setError('')
  }

  async function saveVehicle(event) {
    event.preventDefault()
    if (mutationInFlight.current) return
    mutationInFlight.current = true
    setSaving(true)
    setError('')
    setNotice('')
    let specifications
    try {
      specifications = JSON.parse(form.specifications || '{}')
      if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object') {
        throw new Error('Enter specifications as a JSON object.')
      }
    } catch (parseError) {
      setError(parseError.message || 'Enter valid JSON specifications.')
      mutationInFlight.current = false
      setSaving(false)
      return
    }

    const payload = new FormData()
    payload.append('name', form.name.trim())
    payload.append('brand', form.brand.trim())
    payload.append('model', form.model.trim())
    payload.append('registration_number', form.registration_number.trim())
    payload.append('category', form.category)
    payload.append('rental_price', form.daily_price)
    payload.append('pricing_unit', form.pricing_unit)
    payload.append('fuel_type', form.fuel_type)
    payload.append('transmission', form.transmission)
    if (form.seating_capacity) payload.append('seating_capacity', form.seating_capacity)
    payload.append('description', form.description.trim())
    payload.append('specifications', JSON.stringify(specifications))
    payload.append('is_active', String(form.is_active))
    payload.append('is_available', String(form.is_available))
    payload.append('clear_images', String(clearImages))
    imageFiles.forEach((file) => payload.append('uploaded_images', file))

    try {
      const response = await fetch(editingId ? `/api/vehicles/${editingId}/` : '/api/vehicles/', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: payload,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(vehicleError(data))
      const wasEditing = editingId !== null
      setVehicles((current) => wasEditing
        ? current.map((vehicle) => vehicle.id === data.id ? data : vehicle)
        : [data, ...current])
      setNotice(wasEditing ? 'Vehicle listing updated.' : 'Vehicle added to your shop.')
      setEditorOpen(false)
      setEditingId(null)
      setForm(emptyVehicle)
      setImageFiles([])
      setClearImages(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      mutationInFlight.current = false
      setSaving(false)
    }
  }

  async function deleteVehicle() {
    if (!deleteTarget || mutationInFlight.current) return
    const vehicle = deleteTarget
    mutationInFlight.current = true
    setDeletingId(vehicle.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/vehicles/${vehicle.id}/`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(vehicleError(data))
      }
      setVehicles((current) => current.filter((item) => item.id !== vehicle.id))
      setDeleteTarget(null)
      if (editingId === vehicle.id) cancelEdit()
      setNotice(`${vehicle.brand} ${vehicle.name} was deleted.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      mutationInFlight.current = false
      setDeletingId(null)
    }
  }

  const handleImageSelection = (event) => {
    const files = Array.from(event.target.files || [])
    if (files.length > 8 || files.some((file) => file.size > 5 * 1024 * 1024)) {
      setError(files.length > 8 ? 'Choose no more than 8 images.' : 'Each image must be 5 MB or smaller.')
      event.target.value = ''
      return
    }
    setError('')
    setImageFiles(files)
    if (files.length) setClearImages(false)
  }

  const openAddForm = () => {
    setEditingId(null)
    setForm(emptyVehicle)
    setImageFiles([])
    setClearImages(false)
    setError('')
    setNotice('')
    setEditorOpen(true)
  }

  const categoryNames = {
    motorcycle: 'Motorcycle', scooter: 'Scooter', car: 'Car', suv: 'SUV', van: 'Van', other: 'Other',
  }
  const sortedVehicles = [...vehicles].sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }))

  return <section className="vehicle-manager">
    {onBack && <button className="vehicle-manager-back" type="button" onClick={onBack}><ArrowLeft aria-hidden="true" /> Shop dashboard</button>}
    <div className="vehicle-manager-heading">
      <div><p className="shop-eyebrow">YOUR INVENTORY</p><h2>{initialMode === 'add' ? 'Add a vehicle' : 'Manage vehicles'}</h2><p>Keep your fleet details up to date and ready for renters.</p></div>
      <div className="vehicle-manager-heading-actions"><span className="vehicle-count">{vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'}</span><button className="vehicle-add-button" type="button" onClick={openAddForm}><Plus aria-hidden="true" /> Add Vehicle</button></div>
    </div>
    {notice && <p className="shop-notice" role="status">{notice}</p>}
    {!editorOpen && !deleteTarget && error && vehicles.length > 0 && <p className="shop-error" role="alert">{error}</p>}
    {loading ? <div className="vehicle-loading" role="status"><span className="vehicle-loading-spinner" /> Loading your vehicles…</div> : error && vehicles.length === 0 ? <div className="vehicle-empty-state"><CarFront aria-hidden="true" /><h3>We couldn’t load your garage</h3><p>{error}</p><button type="button" onClick={() => { setError(''); setLoading(true); void loadVehicles() }}>Try again</button></div> : vehicles.length === 0 ? <div className="vehicle-empty-state"><span className="vehicle-empty-icon"><CarFront aria-hidden="true" /></span><p className="shop-eyebrow">YOUR NEXT LISTING STARTS HERE</p><h3>Your garage is waiting</h3><p>Add your first vehicle to help renters discover what your shop offers.</p><button type="button" onClick={openAddForm}><Plus aria-hidden="true" /> Add your first vehicle</button></div> : <div className="managed-vehicle-grid">{sortedVehicles.map((vehicle) => <article className="managed-vehicle-card" key={vehicle.id}>
      <div className="managed-vehicle-card-image">{vehicle.images?.[0] ? <img src={vehicle.images[0].image} alt={vehicle.images[0].alt_text || `${vehicle.brand} ${vehicle.name}`} /> : <div className="managed-vehicle-card-placeholder"><CarFront aria-hidden="true" /><span>Image coming soon</span></div>}<span className="managed-vehicle-card-category">{categoryNames[vehicle.category] || vehicle.category}</span><span className={`managed-vehicle-availability${vehicle.is_available ? '' : ' managed-vehicle-unavailable'}`}><span />{vehicle.is_available ? 'Available' : 'Unavailable'}</span></div>
      <div className="managed-vehicle-card-body"><div className="managed-vehicle-card-title"><div><p>{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p><h3>{vehicle.name}</h3></div><div className="managed-vehicle-price"><strong>NPR {new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(vehicle.rental_price ?? vehicle.daily_price))}</strong><span>/ {vehicle.pricing_unit || 'day'}</span></div></div><p className="managed-vehicle-description">{vehicle.description}</p><div className="managed-vehicle-specs">{vehicle.fuel_type && <span><Fuel aria-hidden="true" />{vehicle.fuel_type}</span>}{vehicle.transmission && <span><Gauge aria-hidden="true" />{vehicle.transmission}</span>}{vehicle.seating_capacity && <span><UsersRound aria-hidden="true" />{vehicle.seating_capacity} seats</span>}</div>{!vehicle.is_active && <p className="managed-vehicle-hidden"><span /> Hidden from marketplace</p>}<div className="managed-vehicle-card-actions"><button className="managed-vehicle-edit" type="button" onClick={() => startEdit(vehicle)}>Edit</button><button className="managed-vehicle-delete" type="button" onClick={() => { setDeleteTarget(vehicle); setError('') }}><Trash2 aria-hidden="true" /> Delete</button><a href={`/vehicles/${vehicle.id}`} onClick={(event) => navigate?.(event, `/vehicles/${vehicle.id}`)}>View details <ArrowUpRight aria-hidden="true" /></a></div></div>
    </article>)}</div>}

    {editorOpen && <div className="vehicle-modal-backdrop"><section className="vehicle-editor-modal" role="dialog" aria-modal="true" aria-labelledby="vehicle-form-heading"><header className="vehicle-editor-modal-header"><div><p className="shop-eyebrow">{editingId ? 'UPDATE YOUR LISTING' : 'ADD TO YOUR FLEET'}</p><h3 id="vehicle-form-heading">{editingId ? 'Edit vehicle' : 'Add a vehicle'}</h3><p>Enter the details renters need to choose their next ride.</p></div><button className="vehicle-modal-close" type="button" onClick={cancelEdit} aria-label="Close vehicle form" disabled={saving}><X aria-hidden="true" /></button></header>{saving && <div className="vehicle-saving-overlay" role="status"><span className="vehicle-loading-spinner" aria-hidden="true" /><strong>Saving vehicle listing…</strong><span>Uploading details and photos. Keep this window open.</span></div>}
      <form className="vehicle-editor" onSubmit={saveVehicle}><fieldset disabled={saving}>
        <div className="vehicle-form-section"><h4>Basic information</h4><div className="vehicle-editor-fields"><label>Vehicle name<input required maxLength={150} value={form.name} onChange={updateField('name')} /></label><label>Brand<input required maxLength={100} value={form.brand} onChange={updateField('brand')} /></label><label>Model<input maxLength={100} value={form.model} onChange={updateField('model')} /></label><label>Registration number<input maxLength={50} value={form.registration_number} onChange={updateField('registration_number')} /></label><label>Category<select value={form.category} onChange={updateField('category')}><option value="motorcycle">Motorcycle</option><option value="scooter">Scooter</option><option value="car">Car</option><option value="suv">SUV</option><option value="van">Van</option><option value="other">Other</option></select></label><label className="vehicle-editor-wide">Description<textarea required rows={3} value={form.description} onChange={updateField('description')} /></label></div></div>
        <div className="vehicle-form-section"><h4>Rental and specifications</h4><div className="vehicle-editor-fields"><label>Rental price<input required type="number" min="0.01" step="0.01" value={form.daily_price} onChange={updateField('daily_price')} /></label><label>Pricing unit<select value={form.pricing_unit} onChange={updateField('pricing_unit')}><option value="hour">Per hour</option><option value="day">Per day</option><option value="week">Per week</option></select></label><label>Fuel type<select value={form.fuel_type} onChange={updateField('fuel_type')}><option value="">Choose fuel type</option><option value="petrol">Petrol</option><option value="diesel">Diesel</option><option value="electric">Electric</option><option value="hybrid">Hybrid</option><option value="other">Other</option></select></label><label>Transmission<select value={form.transmission} onChange={updateField('transmission')}><option value="">Choose transmission</option><option value="manual">Manual</option><option value="automatic">Automatic</option><option value="other">Other</option></select></label><label>Seating capacity<input type="number" min="1" max="99" value={form.seating_capacity} onChange={updateField('seating_capacity')} /></label><label className="vehicle-editor-wide">Additional specifications (JSON)<textarea rows={3} value={form.specifications} onChange={updateField('specifications')} spellCheck="false" /></label></div></div>
        <div className="vehicle-form-section"><h4>Vehicle photos</h4><label className="vehicle-image-upload"><span><CarFront aria-hidden="true" /> Choose JPEG, PNG, or WebP images</span><input key={imageInputKey} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleImageSelection} /><small>Up to 8 images, 5 MB each. Selecting images replaces the existing gallery when saved.</small></label>{imageFiles.length ? <><ImagePreviews files={imageFiles} /><button className="vehicle-text-button" type="button" onClick={() => { setImageFiles([]); setImageInputKey((current) => current + 1); setClearImages(false) }}>Clear selected images</button></> : editingVehicle?.images?.length ? <><div className="vehicle-image-previews">{clearImages ? <p className="vehicle-images-cleared">Current images will be removed when you save.</p> : editingVehicle.images.map((image) => <img key={image.id} src={image.image} alt={image.alt_text || 'Current vehicle image'} />)}</div><label className="vehicle-active-toggle"><input type="checkbox" checked={clearImages} onChange={(event) => setClearImages(event.target.checked)} /> Remove current images</label></> : null}</div>
        <div className="vehicle-form-toggles"><label className="vehicle-active-toggle"><input type="checkbox" checked={form.is_available} onChange={(event) => setForm((current) => ({ ...current, is_available: event.target.checked }))} /> Available for rental</label><label className="vehicle-active-toggle"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} /> List this vehicle publicly</label></div>
        {error && <p className="shop-error" role="alert">{error}</p>}
        <div className="vehicle-editor-actions"><button className="vehicle-cancel-button" type="button" onClick={cancelEdit} disabled={saving}>Cancel</button><button className="vehicle-save-button" type="submit" disabled={saving}>{saving ? <><span className="button-spinner" aria-hidden="true" /> Saving vehicle…</> : editingId ? 'Save changes' : <><Plus aria-hidden="true" /> Add vehicle</>}</button></div>
      </fieldset></form></section></div>}

    {deleteTarget && <div className="vehicle-modal-backdrop vehicle-delete-backdrop"><section className="vehicle-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-vehicle-title" aria-describedby="delete-vehicle-description"><span className="vehicle-delete-icon"><Trash2 aria-hidden="true" /></span><h3 id="delete-vehicle-title">Delete this vehicle?</h3><p id="delete-vehicle-description">This will permanently delete <strong>{deleteTarget.brand} {deleteTarget.name}</strong> and its uploaded images.</p>{error && <p className="shop-error" role="alert">{error}</p>}<div className="vehicle-delete-actions"><button type="button" className="vehicle-cancel-button" onClick={() => { setDeleteTarget(null); setError('') }} disabled={deletingId === deleteTarget.id}>Keep vehicle</button><button type="button" className="managed-vehicle-delete" onClick={deleteVehicle} disabled={deletingId === deleteTarget.id}>{deletingId === deleteTarget.id ? <><span className="button-spinner" aria-hidden="true" /> Deleting…</> : 'Delete vehicle'}</button></div></section></div>}
  </section>
}
