import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, MapPin, Search } from 'lucide-react'
import { LandingNavigation } from './LandingPage.jsx'
import heroImage from '../assets/login_page_hero.webp'
import './VehicleMarketplace.css'

function MarketplaceLayout({ user, accessToken, onLogout, navigate, children }) {
  return <div className="landing-page marketplace-shell"><LandingNavigation user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate} />{children}</div>
}

function money(value) {
  return `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
}

function localDateTime(value) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function VehicleCard({ vehicle, navigate }) {
  const image = vehicle.images?.[0]
  return <a className="market-vehicle-card" href={`/vehicles/${vehicle.id}`} onClick={(event) => navigate(event, `/vehicles/${vehicle.id}`)}>
    <div className="market-vehicle-image">{image ? <img src={image.image} alt={image.alt_text || `${vehicle.brand} ${vehicle.name}`} loading="lazy" /> : <span>{vehicle.category}</span>}<span className="market-category">{vehicle.category}</span><span className={`market-availability${vehicle.is_available ? '' : ' market-unavailable'}`}>{vehicle.is_available ? 'Available' : 'Unavailable'}</span></div>
    <div className="market-vehicle-content"><div className="market-vehicle-title"><div><p>{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p><h2>{vehicle.name}</h2></div><strong>{money(vehicle.rental_price ?? vehicle.daily_price)}<span> / {vehicle.pricing_unit || 'day'}</span></strong></div><div className="market-vehicle-meta"><span><MapPin aria-hidden="true" />{vehicle.shop.shop_name}</span><span><ArrowRight aria-hidden="true" /></span></div></div>
  </a>
}

function ListingPage({ user, accessToken, onLogout, navigate }) {
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [minimumPriceInput, setMinimumPriceInput] = useState('')
  const [maximumPriceInput, setMaximumPriceInput] = useState('')
  const [minimumPrice, setMinimumPrice] = useState('')
  const [maximumPrice, setMaximumPrice] = useState('')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (category) params.set('category', category)
    if (minimumPrice) params.set('daily_price__gte', minimumPrice)
    if (maximumPrice) params.set('daily_price__lte', maximumPrice)
    if (availableOnly) params.set('is_available', 'true')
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
  }, [availableOnly, category, maximumPrice, minimumPrice, refresh, search])

  function submitSearch(event) {
    event.preventDefault()
    const nextSearch = searchInput.trim()
    setLoading(true)
    setError('')
    setSearch(nextSearch)
    setMinimumPrice(minimumPriceInput)
    setMaximumPrice(maximumPriceInput)
    setRefresh((current) => current + 1)
  }

  function selectCategory(event) {
    const nextCategory = event.target.value
    if (nextCategory !== category) {
      setLoading(true)
      setError('')
      setCategory(nextCategory)
    }
  }

  return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate}><main className="vehicle-marketplace">
    <section className="market-hero" style={{ backgroundImage: `linear-gradient(90deg, rgb(10 20 24 / 78%) 0%, rgb(10 20 24 / 53%) 55%, rgb(10 20 24 / 22%) 100%), url(${heroImage})` }}><p>THE RIDESHAREX FLEET</p><h1>Find the right ride<br />for the road ahead.</h1><span>Explore vehicles listed by approved rental shops.</span></section>
    <section className="market-results">
      <form className="market-filters" onSubmit={submitSearch}><label className="market-search"><Search aria-hidden="true" /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search vehicles or brands" aria-label="Search vehicles or brands" /></label><label className="market-category-select"><span className="visually-hidden">Filter by category</span><select value={category} onChange={selectCategory}><option value="">All vehicle types</option><option value="motorcycle">Motorcycles</option><option value="scooter">Scooters</option><option value="car">Cars</option><option value="suv">SUVs</option><option value="van">Vans</option><option value="other">Other</option></select></label><label className="market-price-filter"><span className="visually-hidden">Minimum price</span><input type="number" min="0" step="0.01" value={minimumPriceInput} onChange={(event) => setMinimumPriceInput(event.target.value)} placeholder="Min price" /></label><label className="market-price-filter"><span className="visually-hidden">Maximum price</span><input type="number" min="0" step="0.01" value={maximumPriceInput} onChange={(event) => setMaximumPriceInput(event.target.value)} placeholder="Max price" /></label><label className="market-available-filter"><input type="checkbox" checked={availableOnly} onChange={(event) => { setAvailableOnly(event.target.checked); setLoading(true); setError('') }} /> Available</label><button type="submit">Search</button></form>
      {loading ? <p className="market-state" role="status">Loading available vehicles…</p> : error ? <p className="market-state market-error" role="alert">{error}</p> : vehicles.length ? <><p className="market-count">{vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'} found</p><div className="market-vehicle-grid">{vehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} navigate={navigate} />)}</div></> : <div className="market-empty"><h2>No vehicles found</h2><p>Try a different search or category.</p><button type="button" onClick={() => { setLoading(true); setError(''); setSearch(''); setSearchInput(''); setCategory(''); setMinimumPrice(''); setMaximumPrice(''); setMinimumPriceInput(''); setMaximumPriceInput(''); setAvailableOnly(false); setRefresh((current) => current + 1) }}>Clear filters</button></div>}
    </section>
    <footer className="market-footer"><span>RideShareX</span><span>Vehicles listed by approved rental shops</span></footer>
  </main></MarketplaceLayout>
}

function DetailPage({ vehicleId, user, accessToken, onLogout, navigate }) {
  const [vehicle, setVehicle] = useState(null)
  const [loadedVehicleId, setLoadedVehicleId] = useState(null)
  const [error, setError] = useState('')
  const [selectedImage, setSelectedImage] = useState(0)
  const [bookingNotice, setBookingNotice] = useState('')
  const [bookingFormOpen, setBookingFormOpen] = useState(false)
  const [bookingBusy, setBookingBusy] = useState(false)
  const [quote, setQuote] = useState(null)
  const [bookingDates, setBookingDates] = useState(() => {
    const start = new Date(Date.now() + 24 * 60 * 60 * 1000)
    start.setMinutes(0, 0, 0)
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    return { starts_at: localDateTime(start), ends_at: localDateTime(end), customer_note: '' }
  })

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

  useEffect(() => {
    if (!bookingFormOpen || user?.role !== 'CUSTOMER' || !accessToken || !bookingDates.starts_at || !bookingDates.ends_at) return undefined
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ vehicle_id: vehicleId, starts_at: new Date(bookingDates.starts_at).toISOString(), ends_at: new Date(bookingDates.ends_at).toISOString() })
        const response = await fetch(`/api/bookings/availability/?${params}`, { headers: { Authorization: `Bearer ${accessToken}` } })
        const data = await response.json()
        if (!response.ok) throw new Error(data.detail || 'Choose valid rental dates.')
        setQuote(data)
      } catch (requestError) { setQuote({ error: requestError.message }) }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [bookingFormOpen, bookingDates.starts_at, bookingDates.ends_at, accessToken, user?.role, vehicleId])

  const loading = loadedVehicleId !== vehicleId
  if (loading) return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate}><main className="vehicle-marketplace"><p className="market-state" role="status">Loading vehicle details…</p></main></MarketplaceLayout>
  if (error || !vehicle) return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate}><main className="vehicle-marketplace"><p className="market-state market-error" role="alert">{error || 'This vehicle is not available.'}</p><button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> Back to vehicles</button></main></MarketplaceLayout>

  const mainImage = vehicle.images?.[selectedImage]
  const specifications = [
    ['Model', vehicle.model],
    ['Registration number', vehicle.registration_number],
    ['Category', vehicle.category],
    ['Fuel type', vehicle.fuel_type],
    ['Transmission', vehicle.transmission],
    ['Seating capacity', vehicle.seating_capacity],
    ['Availability', vehicle.is_available ? 'Available for rental' : 'Currently unavailable'],
    ...Object.entries(vehicle.specifications || {}),
  ].filter(([, value]) => value !== null && value !== undefined && value !== '')

  async function submitBooking(event) {
    event.preventDefault()
    if (!user) {
      setBookingNotice('Sign in with a customer account to request this vehicle.')
      return
    }
    if (user.role !== 'CUSTOMER') {
      setBookingNotice('Only customer accounts can request a booking.')
      return
    }
    setBookingBusy(true)
    setBookingNotice('')
    try {
      const response = await fetch('/api/bookings/', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicle_id: vehicle.id, ...bookingDates, starts_at: new Date(bookingDates.starts_at).toISOString(), ends_at: new Date(bookingDates.ends_at).toISOString() }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || Object.values(data).flat().find((value) => typeof value === 'string') || 'The booking request could not be sent.')
      setBookingNotice('Request sent. The rental shop has five minutes to respond. You can track it in your account.')
      setBookingFormOpen(false)
    } catch (requestError) {
      setBookingNotice(requestError.message)
    } finally {
      setBookingBusy(false)
    }
  }

  return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate}><main className="vehicle-marketplace">
    <section className="vehicle-detail">
      <button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> All vehicles</button>
      <div className="vehicle-detail-grid">
        <div className="vehicle-gallery"><div className="vehicle-main-image">{mainImage ? <img src={mainImage.image} alt={mainImage.alt_text || `${vehicle.brand} ${vehicle.name}`} /> : <span>{vehicle.category}</span>}</div>{vehicle.images.length > 1 && <div className="vehicle-thumbnails">{vehicle.images.map((image, index) => <button type="button" className={index === selectedImage ? 'vehicle-thumbnail-active' : ''} key={image.id} onClick={() => setSelectedImage(index)} aria-label={`Show image ${index + 1}`}><img src={image.image} alt="" /></button>)}</div>}</div>
        <div className="vehicle-detail-summary"><span className="vehicle-detail-category">{vehicle.category}</span><p className="vehicle-detail-brand">{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p><h1>{vehicle.name}</h1><p className="vehicle-detail-price">{money(vehicle.rental_price ?? vehicle.daily_price)} <span>/ {vehicle.pricing_unit || 'day'}</span></p><p className="vehicle-detail-description">{vehicle.description}</p><div className="vehicle-shop-summary"><span className="vehicle-shop-icon"><MapPin aria-hidden="true" /></span><div><span>RENTED THROUGH</span><strong>{vehicle.shop.shop_name}</strong><p>{vehicle.shop.address}</p>{vehicle.shop.contact_number && <a href={`tel:${vehicle.shop.contact_number}`}>{vehicle.shop.contact_number}</a>}</div></div><button className="vehicle-book-button" type="button" disabled={!vehicle.is_available} onClick={() => { setBookingNotice(''); setBookingFormOpen((open) => !open) }}>{vehicle.is_available ? <>{bookingFormOpen ? 'Close booking form' : 'Book Now'} <ArrowRight aria-hidden="true" /></> : 'Currently unavailable'}</button>{bookingFormOpen && <form className="vehicle-booking-form" onSubmit={submitBooking}><h2>Request this vehicle</h2><p>The shop has five minutes to respond. The rental period includes pickup time and excludes return time.</p><label>Start date and time<input required type="datetime-local" value={bookingDates.starts_at} onChange={(event) => setBookingDates((current) => ({ ...current, starts_at: event.target.value }))} /></label><label>End date and time<input required type="datetime-local" min={bookingDates.starts_at} value={bookingDates.ends_at} onChange={(event) => setBookingDates((current) => ({ ...current, ends_at: event.target.value }))} /></label>{user?.role === 'CUSTOMER' && <p className="vehicle-booking-quote" role="status">{quote?.error ? quote.error : quote ? `${quote.available ? 'Available for these dates' : 'Already booked for these dates'} · Estimated total ${money(quote.quoted_price)}` : 'Checking availability and estimate…'}</p>}<label>Note for the shop <span>(optional)</span><textarea maxLength={500} rows={3} value={bookingDates.customer_note} onChange={(event) => setBookingDates((current) => ({ ...current, customer_note: event.target.value }))} /></label><button className="vehicle-book-button" type="submit" disabled={bookingBusy}>{bookingBusy ? 'Sending request…' : 'Send booking request'}</button></form>}{bookingNotice && <p className="vehicle-booking-notice" role="status">{bookingNotice}</p>}</div>
      </div>
      <section className="vehicle-specifications"><p className="market-eyebrow">VEHICLE INFORMATION</p><h2>Specifications</h2>{specifications.length ? <dl>{specifications.map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}</dd></div>)}</dl> : <p>No additional specifications have been provided.</p>}</section>
    </section>
    <footer className="market-footer"><span>RideShareX</span><span>Questions about this vehicle? Contact {vehicle.shop.shop_name}.</span></footer>
  </main></MarketplaceLayout>
}

export default function VehicleMarketplace({ vehicleId, user, accessToken, onLogout, navigate }) {
  return vehicleId
    ? <DetailPage key={vehicleId} vehicleId={vehicleId} user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate} />
    : <ListingPage user={user} accessToken={accessToken} onLogout={onLogout} navigate={navigate} />
}
