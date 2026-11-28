import { useCallback, useEffect, useState } from 'react'

const emptyVehicle = {
  name: '', brand: '', category: 'car', daily_price: '', description: '',
  specifications: '{\n  "seats": 5,\n  "transmission": "Automatic"\n}', is_active: true,
}

function vehicleError(data) {
  return data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The vehicle could not be saved.'
}

export default function VehicleManager({ accessToken }) {
  const [vehicles, setVehicles] = useState([])
  const [form, setForm] = useState(emptyVehicle)
  const [imageFiles, setImageFiles] = useState([])
  const [clearImages, setClearImages] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [deleteId, setDeleteId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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
    setDeleteId(null)
    setImageFiles([])
    setClearImages(false)
    setForm({
      name: vehicle.name,
      brand: vehicle.brand,
      category: vehicle.category,
      daily_price: vehicle.daily_price,
      description: vehicle.description,
      specifications: JSON.stringify(vehicle.specifications || {}, null, 2),
      is_active: vehicle.is_active,
    })
    setNotice('')
    setError('')
    document.getElementById('vehicle-form-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function cancelEdit() {
    setEditingId(null)
    setImageFiles([])
    setClearImages(false)
    setForm(emptyVehicle)
    setError('')
  }

  async function saveVehicle(event) {
    event.preventDefault()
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
      setSaving(false)
      return
    }

    const payload = new FormData()
    payload.append('name', form.name.trim())
    payload.append('brand', form.brand.trim())
    payload.append('category', form.category)
    payload.append('daily_price', form.daily_price)
    payload.append('description', form.description.trim())
    payload.append('specifications', JSON.stringify(specifications))
    payload.append('is_active', String(form.is_active))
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
      setNotice(editingId ? 'Vehicle listing updated.' : 'Vehicle added to your shop.')
      setEditingId(null)
      setForm(emptyVehicle)
      setImageFiles([])
      setClearImages(false)
      await loadVehicles()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function deleteVehicle(vehicle) {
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
      setDeleteId(null)
      if (editingId === vehicle.id) cancelEdit()
      setNotice(`${vehicle.brand} ${vehicle.name} was deleted.`)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return <section className="vehicle-manager">
    <div className="vehicle-manager-heading"><div><p className="shop-eyebrow">YOUR INVENTORY</p><h2>Vehicle listings</h2><p>Manage the vehicles customers can discover from your shop.</p></div><span className="vehicle-count">{vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'}</span></div>
    <form className="vehicle-editor" onSubmit={saveVehicle}>
      <div className="vehicle-editor-heading"><h3 id="vehicle-form-heading">{editingId ? 'Edit vehicle' : 'Add a vehicle'}</h3>{editingId && <button type="button" className="vehicle-text-button" onClick={cancelEdit}>Cancel edit</button>}</div>
      <div className="vehicle-editor-fields">
        <label>Vehicle name<input required maxLength={150} value={form.name} onChange={updateField('name')} /></label>
        <label>Brand<input required maxLength={100} value={form.brand} onChange={updateField('brand')} /></label>
        <label>Category<select value={form.category} onChange={updateField('category')}><option value="motorcycle">Motorcycle</option><option value="scooter">Scooter</option><option value="car">Car</option><option value="suv">SUV</option><option value="van">Van</option><option value="other">Other</option></select></label>
        <label>Price per day<input required type="number" min="0.01" step="0.01" value={form.daily_price} onChange={updateField('daily_price')} /></label>
        <label className="vehicle-editor-wide">Description<textarea required rows={3} value={form.description} onChange={updateField('description')} /></label>
        <label className="vehicle-editor-wide">Specifications (JSON)<textarea rows={5} value={form.specifications} onChange={updateField('specifications')} spellCheck="false" /></label>
        <label className="vehicle-editor-wide">Vehicle images<input type="file" accept="image/*" multiple onChange={(event) => { setImageFiles(Array.from(event.target.files || [])); if (event.target.files?.length) setClearImages(false) }} /><span className="vehicle-field-hint">Up to 8 images, 10 MB each. Selecting images while editing replaces the current gallery.</span></label>
        {editingId && <label className="vehicle-active-toggle"><input type="checkbox" checked={clearImages} onChange={(event) => { setClearImages(event.target.checked); if (event.target.checked) setImageFiles([]) }} /> Remove current images</label>}
        <label className="vehicle-active-toggle"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} /> List this vehicle publicly</label>
      </div>
      {error && <p className="shop-error" role="alert">{error}</p>}
      {notice && <p className="shop-notice" role="status">{notice}</p>}
      <button className="shop-submit" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save vehicle' : 'Add vehicle'}</button>
    </form>
    {loading ? <p className="shop-empty" role="status">Loading your vehicles…</p> : vehicles.length === 0 ? <p className="shop-empty">No vehicle listings yet. Add your first vehicle above.</p> : <div className="managed-vehicle-list">{vehicles.map((vehicle) => <article className={`managed-vehicle${vehicle.is_active ? '' : ' managed-vehicle-inactive'}`} key={vehicle.id}>
      {vehicle.images[0] ? <img className="managed-vehicle-image" src={vehicle.images[0].image} alt={vehicle.images[0].alt_text || `${vehicle.brand} ${vehicle.name}`} /> : <div className="managed-vehicle-image managed-vehicle-placeholder" aria-hidden="true">{vehicle.category.toUpperCase()}</div>}
      <div className="managed-vehicle-copy"><span className="managed-vehicle-category">{vehicle.category}{!vehicle.is_active && ' · Hidden'}</span><h3>{vehicle.brand} {vehicle.name}</h3><p>${Number(vehicle.daily_price).toFixed(2)} <span>/ day</span> · {vehicle.images.length} {vehicle.images.length === 1 ? 'image' : 'images'}</p></div>
      <div className="managed-vehicle-actions">{deleteId === vehicle.id ? <><button type="button" className="managed-vehicle-delete" onClick={() => deleteVehicle(vehicle)}>Confirm delete</button><button type="button" onClick={() => setDeleteId(null)}>Cancel</button></> : <><button type="button" onClick={() => startEdit(vehicle)}>Edit</button><button type="button" className="managed-vehicle-delete" onClick={() => setDeleteId(vehicle.id)}>Delete</button></>}</div>
    </article>)}</div>}
  </section>
}
