import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, MapPin, Search } from 'lucide-react'
import { LandingNavigation } from './LandingPage.jsx'
import './VehicleMarketplace.css'

function MarketplaceLayout({ user, accessToken, onLogout, onSwitchAccount, navigate, children }) {
  return <div className="landing-page marketplace-shell"><LandingNavigation user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} />{children}</div>
}

function money(value) {
  return `NPR ${new Intl.NumberFormat('en-NP', { maximumFractionDigits: 2 }).format(Number(value || 0))}`
}

const MAX_DAILY_PRICE = 50000
const PRICE_STEP = 500

function localDateTime(value) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function VehicleCard({ vehicle, navigate, showLocation = false }) {
  const image = vehicle.images?.[0]
  const location = showLocation ? (vehicle.shop.address || vehicle.shop.shop_name) : vehicle.shop.shop_name
  return <a className="market-vehicle-card" href={`/vehicles/${vehicle.id}`} onClick={(event) => navigate(event, `/vehicles/${vehicle.id}`)}>
    <div className="market-vehicle-image">{image ? <img src={image.image} alt={image.alt_text || `${vehicle.brand} ${vehicle.name}`} loading="lazy" /> : <span>{vehicle.category}</span>}<span className="market-category">{vehicle.category}</span></div>
    <div className="market-vehicle-content"><div className="market-vehicle-title"><div><p>{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p><h2>{vehicle.name}</h2></div><strong>{money(vehicle.rental_price ?? vehicle.daily_price)}<span> / {vehicle.pricing_unit || 'day'}</span></strong></div><div className="market-vehicle-meta"><span><MapPin aria-hidden="true" />{location}</span><span><ArrowRight aria-hidden="true" /></span></div></div>
  </a>
}

function ListingPage({ user, accessToken, onLogout, onSwitchAccount, navigate }) {
  const [vehicles, setVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [categoryInput, setCategoryInput] = useState('')
  const [minimumPriceInput, setMinimumPriceInput] = useState('0')
  const [maximumPriceInput, setMaximumPriceInput] = useState(String(MAX_DAILY_PRICE))
  const [minimumPrice, setMinimumPrice] = useState('')
  const [maximumPrice, setMaximumPrice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [applyingFilters, setApplyingFilters] = useState(false)
  const applyingFiltersRef = useRef(false)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (category) params.set('category', category)
    if (minimumPrice) params.set('daily_price__gte', minimumPrice)
    if (maximumPrice) params.set('daily_price__lte', maximumPrice)
    fetch(`/api/vehicles/${params.size ? `?${params}` : ''}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Vehicles could not be loaded.')
        return data
      })
      .then((data) => { if (active) setVehicles(data) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => {
        if (active) {
          setLoading(false)
          setApplyingFilters(false)
          applyingFiltersRef.current = false
        }
      })
    return () => { active = false }
  }, [category, maximumPrice, minimumPrice, refresh, search])

  function changePrice(which, rawValue) {
    const value = rawValue.startsWith('-') ? '0' : rawValue.replace(/\D/g, '')
    const parsed = value === '' ? null : Math.min(Number(value), MAX_DAILY_PRICE)
    if (which === 'minimum') {
      setMinimumPriceInput(value === '' ? '' : String(parsed))
      if (parsed !== null && maximumPriceInput !== '' && parsed > Number(maximumPriceInput)) setMaximumPriceInput(String(parsed))
    } else {
      setMaximumPriceInput(value === '' ? '' : String(parsed))
      if (parsed !== null && minimumPriceInput !== '' && parsed < Number(minimumPriceInput)) setMinimumPriceInput(String(parsed))
    }
  }

  function stepPrice(which, amount) {
    const current = Number(which === 'minimum' ? minimumPriceInput : maximumPriceInput) || 0
    const next = Math.max(0, Math.min(MAX_DAILY_PRICE, current + amount))
    changePrice(which, String(next))
  }

  function submitSearch(event) {
    event.preventDefault()
    if (applyingFiltersRef.current) return
    applyingFiltersRef.current = true
    setApplyingFilters(true)
    const nextSearch = searchInput.trim()
    setLoading(true)
    setError('')
    setSearch(nextSearch)
    setCategory(categoryInput)
    const minimum = minimumPriceInput === '' ? '' : String(Math.min(Number(minimumPriceInput), MAX_DAILY_PRICE))
    const maximum = maximumPriceInput === '' || Number(maximumPriceInput) >= MAX_DAILY_PRICE ? '' : String(Number(maximumPriceInput))
    setMinimumPrice(minimum && Number(minimum) > 0 ? minimum : '')
    setMaximumPrice(maximum)
    setRefresh((current) => current + 1)
  }

  function resetFilters() {
    if (applyingFiltersRef.current) return
    applyingFiltersRef.current = true
    setApplyingFilters(true)
    setLoading(true)
    setError('')
    setSearchInput('')
    setSearch('')
    setCategoryInput('')
    setCategory('')
    setMinimumPriceInput('0')
    setMaximumPriceInput(String(MAX_DAILY_PRICE))
    setMinimumPrice('')
    setMaximumPrice('')
    setRefresh((current) => current + 1)
  }

  const hasSelectedFilters = Boolean(searchInput.trim() || categoryInput || (minimumPriceInput !== '' && Number(minimumPriceInput) > 0) || (maximumPriceInput !== '' && Number(maximumPriceInput) < MAX_DAILY_PRICE))
  const sortedVehicles = [...vehicles].sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }))

  return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate}><main className="vehicle-marketplace">
    <section className="market-results">
      <aside className="market-filter-sidebar" aria-label="Vehicle search and filters">
        <form className="market-filters" onSubmit={submitSearch}>
        <label className="market-category-select">
          <span>Vehicle type</span>
          <select value={categoryInput} onChange={(event) => setCategoryInput(event.target.value)}><option value="">All vehicle types</option><option value="motorcycle">Motorcycles</option><option value="scooter">Scooters</option><option value="car">Cars</option><option value="suv">SUVs</option></select>
        </label>
        <div className="market-price-range">
          <div className="market-price-range-heading"><span>Daily price</span></div>
          <div className="market-price-inputs">
            <label className="market-price-control"><span>Minimum price</span><span className="market-price-input"><span>Rs.</span><input type="number" min="0" max={MAX_DAILY_PRICE} step="1" value={minimumPriceInput} aria-label="Minimum daily price" onChange={(event) => changePrice('minimum', event.target.value)} onBlur={() => { if (minimumPriceInput === '') setMinimumPriceInput('0') }} /><span className="market-price-stepper"><button type="button" aria-label="Decrease minimum price by Rs. 500" onClick={() => stepPrice('minimum', -PRICE_STEP)}>−</button><button type="button" aria-label="Increase minimum price by Rs. 500" onClick={() => stepPrice('minimum', PRICE_STEP)}>+</button></span></span></label>
            <label className="market-price-control"><span>Maximum price</span><span className="market-price-input"><span>Rs.</span><input type="number" min="0" max={MAX_DAILY_PRICE} step="1" value={maximumPriceInput} aria-label="Maximum daily price" onChange={(event) => changePrice('maximum', event.target.value)} onBlur={() => { if (maximumPriceInput === '') setMaximumPriceInput(String(MAX_DAILY_PRICE)) }} /><span className="market-price-stepper"><button type="button" aria-label="Decrease maximum price by Rs. 500" onClick={() => stepPrice('maximum', -PRICE_STEP)}>−</button><button type="button" aria-label="Increase maximum price by Rs. 500" onClick={() => stepPrice('maximum', PRICE_STEP)}>+</button></span></span></label>
          </div>
        </div>
        <label className="market-search">
          <span>Search vehicles</span>
          <span className="market-search-field"><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Make, model or brand" aria-label="Search vehicles by make, model or brand" /><button className="market-search-submit" type="submit" aria-label="Search vehicles" disabled={applyingFilters}><Search aria-hidden="true" /></button></span>
        </label>
        <button className="market-apply-button" type="submit" disabled={applyingFilters}>{applyingFilters && <span className="button-spinner" aria-hidden="true" />}{applyingFilters ? 'Applying filters…' : 'Apply filters'}</button>
        {hasSelectedFilters && <button className="market-reset-button" type="button" onClick={resetFilters} disabled={applyingFilters}>Clear filters</button>}
        </form>
      </aside>
      <div className="market-listings">
        {loading ? <p className="market-state" role="status">Loading available vehicles…</p> : error ? <p className="market-state market-error" role="alert">{error}</p> : sortedVehicles.length ? <><p className="market-count">{sortedVehicles.length} {sortedVehicles.length === 1 ? 'vehicle' : 'vehicles'} found</p><div className="market-vehicle-grid">{sortedVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} navigate={navigate} />)}</div></> : <div className="market-empty"><h2>No vehicles found</h2><p>Try a different search or category.</p><button type="button" onClick={resetFilters}>Clear filters</button></div>}
      </div>
    </section>
  </main></MarketplaceLayout>
}

function DetailPage({ vehicleId, user, accessToken, onLogout, onSwitchAccount, navigate }) {
  const [vehicle, setVehicle] = useState(null)
  const [loadedVehicleId, setLoadedVehicleId] = useState(null)
  const [recommendedVehicles, setRecommendedVehicles] = useState([])
  const [recommendationsLoading, setRecommendationsLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedImage, setSelectedImage] = useState(0)
  const [bookingNotice, setBookingNotice] = useState('')
  const [bookingFormOpen, setBookingFormOpen] = useState(false)
  const [bookingBusy, setBookingBusy] = useState(false)
  const bookingRequestActive = useRef(false)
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
    if (!vehicle?.category) return undefined
    let active = true
    const params = new URLSearchParams({ category: vehicle.category })
    setRecommendationsLoading(true)
    fetch(`/api/vehicles/?${params}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Similar vehicles could not be loaded.')
        return data
      })
      .then((data) => {
        if (active) setRecommendedVehicles(data.filter((item) => String(item.id) !== String(vehicle.id)).slice(0, 4))
      })
      .catch(() => { if (active) setRecommendedVehicles([]) })
      .finally(() => { if (active) setRecommendationsLoading(false) })
    return () => { active = false }
  }, [vehicle])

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
  if (loading) return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate}><main className="vehicle-marketplace"><p className="market-state" role="status">Loading vehicle details…</p></main></MarketplaceLayout>
  if (error || !vehicle) return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate}><main className="vehicle-marketplace"><p className="market-state market-error" role="alert">{error || 'This vehicle is not available.'}</p><button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> Back to vehicles</button></main></MarketplaceLayout>

  const mainImage = vehicle.images?.[selectedImage]
  const galleryImages = vehicle.images?.filter((_, index) => index !== selectedImage) || []
  const galleryOverview = [
    ['Type', vehicle.category],
    ['Transmission', vehicle.transmission],
    ['Seats', vehicle.seating_capacity],
    ['Fuel', vehicle.fuel_type],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '')
  const specifications = [
    ['Model', vehicle.model],
    ['Registration number', vehicle.registration_number],
    ['Fuel type', vehicle.fuel_type],
    ['Transmission', vehicle.transmission],
    ['Seating capacity', vehicle.seating_capacity],
    ...Object.entries(vehicle.specifications || {}),
  ].filter(([, value]) => value !== null && value !== undefined && value !== '')

  async function submitBooking(event) {
    event.preventDefault()
    if (bookingRequestActive.current) return
    if (!user) {
      setBookingNotice('Sign in with a customer account to request this vehicle.')
      return
    }
    if (user.role !== 'CUSTOMER') {
      setBookingNotice('Only customer accounts can request a booking.')
      return
    }
    bookingRequestActive.current = true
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
      bookingRequestActive.current = false
      setBookingBusy(false)
    }
  }

  return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate}><main className="vehicle-marketplace">
    <section className="vehicle-detail">
      <button className="market-back-button" type="button" onClick={(event) => navigate(event, '/vehicles')}><ArrowLeft aria-hidden="true" /> All vehicles</button>
      <div className="vehicle-detail-grid">
        <div className="vehicle-gallery">
          <div className="vehicle-main-image">{mainImage ? <img src={mainImage.image} alt={mainImage.alt_text || `${vehicle.brand} ${vehicle.name}`} /> : <span>{vehicle.category}</span>}</div>
          {galleryImages.length > 0 && <div className="vehicle-gallery-more" aria-label="More vehicle photos">{galleryImages.map((image) => {
            const index = vehicle.images.findIndex((item) => item.id === image.id)
            return <button type="button" className="vehicle-gallery-photo" key={image.id} onClick={() => setSelectedImage(index)} aria-label={`Show image ${index + 1}`}><img src={image.image} alt={image.alt_text || `${vehicle.brand} ${vehicle.name}, photo ${index + 1}`} /><span>Photo {index + 1}</span></button>
          })}</div>}
          {(galleryOverview.length > 0 || vehicle.description) && <section className="vehicle-gallery-overview" aria-label="Vehicle overview"><div className="vehicle-gallery-overview-title"><p className="market-eyebrow">VEHICLE OVERVIEW</p>{galleryOverview.length > 0 && <span>{galleryOverview.length} key details</span>}</div>{galleryOverview.length > 0 && <dl>{galleryOverview.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}{vehicle.description && <p className="vehicle-gallery-description">{vehicle.description}</p>}</section>}
        </div>
        <div className="vehicle-detail-summary">
          <div className="vehicle-detail-badges"><span className="vehicle-detail-category">{vehicle.category}</span><span className={`vehicle-detail-availability${vehicle.is_available ? '' : ' is-unavailable'}`}><i />{vehicle.is_available ? 'Available to rent' : 'Currently unavailable'}</span></div>
          <p className="vehicle-detail-brand">{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p>
          <h1>{vehicle.name}</h1>
          <p className="vehicle-detail-price">{money(vehicle.rental_price ?? vehicle.daily_price)} <span>/ {vehicle.pricing_unit || 'day'}</span></p>
          <section className="vehicle-specifications"><div className="vehicle-specifications-heading"><div><p className="market-eyebrow">VEHICLE INFORMATION</p><h2>Specifications</h2></div></div>{specifications.length ? <dl>{specifications.map(([key, value]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}</dd></div>)}</dl> : <p>No additional specifications have been provided.</p>}</section>
          <div className="vehicle-shop-summary"><span className="vehicle-shop-icon"><MapPin aria-hidden="true" /></span><div><span>RENTED THROUGH</span><strong>{vehicle.shop.shop_name}</strong><p>{vehicle.shop.address}</p>{vehicle.shop.contact_number && <a href={`tel:${vehicle.shop.contact_number}`}>{vehicle.shop.contact_number}</a>}</div></div>
          <button className="vehicle-book-button" type="button" disabled={!vehicle.is_available || bookingBusy} onClick={() => { setBookingNotice(''); setBookingFormOpen((open) => !open) }}>{bookingBusy ? 'Sending request…' : vehicle.is_available ? <>{bookingFormOpen ? 'Close booking form' : 'Book Now'} <ArrowRight aria-hidden="true" /></> : 'Currently unavailable'}</button>
          {bookingFormOpen && <form className="vehicle-booking-form" onSubmit={submitBooking}><h2>Request this vehicle</h2><p>The shop has five minutes to respond. The rental period includes pickup time and excludes return time.</p><label>Start date and time<input required type="datetime-local" value={bookingDates.starts_at} onChange={(event) => setBookingDates((current) => ({ ...current, starts_at: event.target.value }))} /></label><label>End date and time<input required type="datetime-local" min={bookingDates.starts_at} value={bookingDates.ends_at} onChange={(event) => setBookingDates((current) => ({ ...current, ends_at: event.target.value }))} /></label>{user?.role === 'CUSTOMER' && <p className="vehicle-booking-quote" role="status">{quote?.error ? quote.error : quote ? `${quote.available ? 'Available for these dates' : 'Already booked for these dates'} · Estimated total ${money(quote.quoted_price)}` : 'Checking availability and estimate…'}</p>}<label>Note for the shop <span>(optional)</span><textarea maxLength={500} rows={3} value={bookingDates.customer_note} onChange={(event) => setBookingDates((current) => ({ ...current, customer_note: event.target.value }))} /></label><button className="vehicle-book-button" type="submit" disabled={bookingBusy}>{bookingBusy ? 'Sending request…' : 'Send booking request'}</button></form>}
          {bookingNotice && <p className="vehicle-booking-notice" role="status">{bookingNotice}</p>}
        </div>
      </div>
      {(recommendationsLoading || recommendedVehicles.length > 0) && <section className="vehicle-recommendations" aria-labelledby="vehicle-recommendations-title"><div className="vehicle-recommendations-heading"><div><p className="market-eyebrow">MORE TO EXPLORE</p><h2 id="vehicle-recommendations-title">Recommended similar vehicles</h2><p>More {vehicle.category} options from our rental partners.</p></div></div>{recommendationsLoading ? <p className="vehicle-recommendations-loading" role="status">Finding similar vehicles…</p> : <div className="market-vehicle-grid">{recommendedVehicles.map((item) => <VehicleCard key={item.id} vehicle={item} navigate={navigate} showLocation />)}</div>}</section>}
    </section>
    <footer className="market-footer"><span>RideShareX</span><span>Questions about this vehicle? Contact {vehicle.shop.shop_name}.</span></footer>
  </main></MarketplaceLayout>
}

export default function VehicleMarketplace({ vehicleId, user, accessToken, onLogout, onSwitchAccount, navigate }) {
  return vehicleId
    ? <DetailPage key={vehicleId} vehicleId={vehicleId} user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} />
    : <ListingPage user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} />
}
