import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, MapPin, Search } from 'lucide-react'
import './VehicleMarketplace.css'

function money(value) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value || 0))
}

function VehicleCard({ vehicle, navigate }) {
  const image = vehicle.images?.[0]
  return <a className="market-vehicle-card" href={`/vehicles/${vehicle.id}`} onClick={(event) => navigate(event, `/vehicles/${vehicle.id}`)}>
    <div className="market-vehicle-image">{image ? <img src={image.image} alt={image.alt_text || `${vehicle.brand} ${vehicle.name}`} loading="lazy" /> : <span>{vehicle.category}</span>}<span className="market-category">{vehicle.category}</span></div>
    <div className="market-vehicle-content"><div className="market-vehicle-title"><div><p>{vehicle.brand}</p><h2>{vehicle.name}</h2></div><strong>{money(vehicle.daily_price)}<span> / day</span></strong></div><div className="market-vehicle-meta"><span><MapPin aria-hidden="true" />{vehicle.shop.shop_name}</span><span><ArrowRight aria-hidden="true" /></span></div></div>
  </a>
}

function ListingPage({ navigate }) {
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (category) params.set('category', category)
    fetch(`/api/vehicles/${params.size ? `?${params}` : ''}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Vehicles could not be loaded.')
        return data
      })
      .then((data) => { if (active) setVehicles(data) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [category, search])

  function submitSearch(event) {
    event.preventDefault()
    const nextSearch = searchInput.trim()
    if (nextSearch !== search) {
      setLoading(true)
      setError('')
      setSearch(nextSearch)
    }
  }

  function selectCategory(event) {
    const nextCategory = event.target.value
    if (nextCategory !== category) {
      setLoading(true)
      setError('')
      setCategory(nextCategory)
    }
  }

  return <main className="vehicle-marketplace">
    <header className="market-header"><a className="market-brand" href="/" onClick={(event) => navigate(event, '/')}>RideShare<span>X</span></a><nav><a href="/" onClick={(event) => navigate(event, '/')}>Home</a><span>Vehicle marketplace</span></nav></header>
    <section className="market-hero"><p>THE RIDESHAREX FLEET</p><h1>Find the right ride<br />for the road ahead.</h1><span>Explore vehicles listed by approved rental shops.</span></section>
    <section className="market-results">
      <form className="market-filters" onSubmit={submitSearch}><label className="market-search"><Search aria-hidden="true" /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search vehicles or brands" aria-label="Search vehicles or brands" /></label><label className="market-category-select"><span className="visually-hidden">Filter by category</span><select value={category} onChange={selectCategory}><option value="">All vehicle types</option><option value="motorcycle">Motorcycles</option><option value="scooter">Scooters</option><option value="car">Cars</option><option value="suv">SUVs</option><option value="van">Vans</option><option value="other">Other</option></select></label><button type="submit">Search</button></form>
      {loading ? <p className="market-state" role="status">Loading available vehicles…</p> : error ? <p className="market-state market-error" role="alert">{error}</p> : vehicles.length ? <><p className="market-count">{vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'} available</p><div className="market-vehicle-grid">{vehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} navigate={navigate} />)}</div></> : <div className="market-empty"><h2>No vehicles found</h2><p>Try a different search or category.</p><button type="button" onClick={() => { if (search || category) setLoading(true); setError(''); setSearch(''); setSearchInput(''); setCategory('') }}>Clear filters</button></div>}
    </section>
    <footer className="market-footer"><span>RideShareX</span><span>Vehicles listed by approved rental shops</span></footer>
  </main>
}

function DetailPage({ vehicleId, user, navigate }) {
  const [vehicle, setVehicle] = useState(null)
  const [loadedVehicleId, setLoadedVehicleId] = useState(null)
  const [error, setError] = useState('')
  const [selectedImage, setSelectedImage] = useState(0)
  const [bookingNotice, setBookingNotice] = useState('')

  useEffect(() => {
    let active = true
    fetch(`/api/vehicles/${vehicleId}/`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'This vehicle is not available.')
        return data
      })
      .then((data) => { if (active) { setVehicle(data); setError(''); setSelectedImage(0); setLoadedVehicleId(vehicleId) } })
      .catch((requestError) => { if (active) { setError(requestError.message); setLoadedVehicleId(vehicleId) } })
    return () => { active = false }
  }, [vehicleId])

  const loading = loadedVehicleId !== vehicleId
  if (loading) return <main className="vehicle-marketplace"><p className="market-state" role="status">Loading vehicle details…</p></main>
  if (error || !vehicle) return <main className="vehicle-marketplace"><p className="market-state market-error" role="alert">{error || 'This vehicle is not available.'}</p><button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> Back to vehicles</button></main>

  const mainImage = vehicle.images?.[selectedImage]
  const specifications = Object.entries(vehicle.specifications || {})

  return <main className="vehicle-marketplace">
    <header className="market-header"><a className="market-brand" href="/" onClick={(event) => navigate(event, '/')}>RideShare<span>X</span></a><nav><a href="/vehicles" onClick={(event) => navigate(event, '/vehicles')}>Browse vehicles</a><span>Vehicle details</span></nav></header>
    <section className="vehicle-detail">
      <button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> All vehicles</button>
      <div className="vehicle-detail-grid">
        <div className="vehicle-gallery"><div className="vehicle-main-image">{mainImage ? <img src={mainImage.image} alt={mainImage.alt_text || `${vehicle.brand} ${vehicle.name}`} /> : <span>{vehicle.category}</span>}</div>{vehicle.images.length > 1 && <div className="vehicle-thumbnails">{vehicle.images.map((image, index) => <button type="button" className={index === selectedImage ? 'vehicle-thumbnail-active' : ''} key={image.id} onClick={() => setSelectedImage(index)} aria-label={`Show image ${index + 1}`}><img src={image.image} alt="" /></button>)}</div>}</div>
        <div className="vehicle-detail-summary"><span className="vehicle-detail-category">{vehicle.category}</span><p className="vehicle-detail-brand">{vehicle.brand}</p><h1>{vehicle.name}</h1><p className="vehicle-detail-price">{money(vehicle.daily_price)} <span>/ day</span></p><p className="vehicle-detail-description">{vehicle.description}</p><div className="vehicle-shop-summary"><span className="vehicle-shop-icon"><MapPin aria-hidden="true" /></span><div><span>RENTED THROUGH</span><strong>{vehicle.shop.shop_name}</strong><p>{vehicle.shop.address}</p>{vehicle.shop.contact_number && <a href={`tel:${vehicle.shop.contact_number}`}>{vehicle.shop.contact_number}</a>}</div></div><button className="vehicle-book-button" type="button" onClick={() => setBookingNotice(user ? 'Booking requests are not available yet. Please contact the rental shop to ask about this vehicle.' : 'Sign in to continue. Booking requests are not available yet.')}>Book Now <ArrowRight aria-hidden="true" /></button>{bookingNotice && <p className="vehicle-booking-notice" role="status">{bookingNotice}</p>}</div>
      </div>
      <section className="vehicle-specifications"><p className="market-eyebrow">VEHICLE INFORMATION</p><h2>Specifications</h2>{specifications.length ? <dl>{specifications.map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}</dd></div>)}</dl> : <p>No additional specifications have been provided.</p>}</section>
    </section>
    <footer className="market-footer"><span>RideShareX</span><span>Questions about this vehicle? Contact {vehicle.shop.shop_name}.</span></footer>
  </main>
}

export default function VehicleMarketplace({ vehicleId, user, navigate }) {
  return vehicleId
    ? <DetailPage key={vehicleId} vehicleId={vehicleId} user={user} navigate={navigate} />
    : <ListingPage navigate={navigate} />
}
