import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, LoaderCircle, LocateFixed, MapPin, Search } from 'lucide-react'
import LocationMap from '../components/LocationMapView.jsx'
import { formatDistance, getShopDirectionsUrl } from '../utils/location.js'
import { LandingNavigation } from './LandingPage.jsx'
import { recommendLocationVehicles } from './locationRecommendations.js'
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

function VehicleCard({ vehicle, navigate, selectedShopId }) {
  const image = vehicle.images?.[0]
  const formattedDistance = formatDistance(vehicle.distance_km)
  const distance = formattedDistance
  return <a className={`market-vehicle-card${String(selectedShopId) === String(vehicle.shop.id) ? ' is-map-selected' : ''}`} href={`/vehicles/${vehicle.id}`} onClick={(event) => navigate(event, `/vehicles/${vehicle.id}`)}>
    <div className="market-vehicle-image">{image ? <img src={image.image} alt={image.alt_text || `${vehicle.brand} ${vehicle.name}`} loading="lazy" /> : <span>{vehicle.category}</span>}{!vehicle.is_available && <span className="market-availability market-unavailable">Unavailable</span>}<span className="market-category">{vehicle.category}</span></div>
    <div className="market-vehicle-content"><div className="market-vehicle-title"><div><p>{vehicle.brand}{vehicle.model ? ` · ${vehicle.model}` : ''}</p><h2>{vehicle.name}</h2></div><strong>{money(vehicle.rental_price ?? vehicle.daily_price)}<span> / {vehicle.pricing_unit || 'day'}</span></strong></div>{distance && <div className="market-vehicle-meta"><span><MapPin aria-hidden="true" />{distance}</span></div>}</div>
  </a>
}

export function LocationDiscovery({ onClose = () => {}, compact = false, location = null, onLocationChange = () => {}, radiusKm = 10, onRadiusChange = () => {}, vehicles = [], loadingVehicles = false, vehicleError = '', selectedShopId = null, onSelectShop = () => {}, navigate = () => {}, search = '', category = '' }) {
  const [shopResponse, setShopResponse] = useState({ key: null, shops: [], error: '' })
  const [shopVehiclesResponse, setShopVehiclesResponse] = useState({ shopId: null, vehicles: [], error: '' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [mobilePane, setMobilePane] = useState('map')
  const shopParams = new URLSearchParams()
  if (location) {
    shopParams.set('latitude', location.latitude)
    shopParams.set('longitude', location.longitude)
    shopParams.set('radius_km', radiusKm)
  }
  const shopQueryKey = shopParams.toString()
  const loadingShops = shopResponse.key !== shopQueryKey
  const shops = loadingShops ? [] : shopResponse.shops
  const shopError = loadingShops ? '' : shopResponse.error

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    if (compact && !location) { setShopResponse({ key: shopQueryKey, shops: [], error: '' }); return () => { active = false; controller.abort() } }
    fetch(`/api/auth/shops/locations/?${shopQueryKey}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => [])
        if (!response.ok) throw new Error(data.detail || 'Shop locations could not be loaded.')
        return data
      })
      .then((data) => { if (active) setShopResponse({ key: shopQueryKey, shops: data, error: '' }) })
      .catch((error) => { if (active && error.name !== 'AbortError') setShopResponse({ key: shopQueryKey, shops: [], error: error.message }) })
    return () => { active = false; controller.abort() }
  }, [shopQueryKey])

  function requestLocation() {
    if (!navigator.geolocation) {
      setMessage(compact ? 'Location services are unavailable in this browser. You can continue browsing all vehicles.' : 'Location services are unavailable in this browser. You can select a point on the map instead.')
      return
    }
    setBusy(true); setMessage('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { onLocationChange({ latitude: coords.latitude, longitude: coords.longitude, label: 'Current location', source: 'device' }); setBusy(false); setMessage('Your location is shown for this visit only.') },
      (error) => {
        const messages = {
          1: compact ? 'Location permission was denied. You can continue browsing all vehicles.' : 'Location permission was denied. You can still browse or choose a location on the map.',
          2: compact ? 'Your location could not be determined. Try again, or continue browsing all vehicles.' : 'Your location could not be determined. Try again or choose a location on the map.',
          3: compact ? 'Finding your location took too long. Try again, or continue browsing all vehicles.' : 'Finding your location took too long. Try again or choose a location on the map.',
        }
        setMessage(messages[error.code] || (compact ? 'Your location could not be determined. You can continue browsing all vehicles.' : 'Your location could not be determined. You can choose a point on the map instead.'))
        setBusy(false)
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  function chooseManual(point) {
    onLocationChange({ ...point, label: 'Selected map location', source: 'manual' })
    setMessage('Manual location selected for this visit.')
  }

  const selectedShop = shops.find((shop) => String(shop.id) === String(selectedShopId))
  const locatedShopIds = shops.map((shop) => shop.id).join(',')
  const mapCenter = selectedShop ? [Number(selectedShop.latitude), Number(selectedShop.longitude)] : location ? [location.latitude, location.longitude] : null
  const recommendationSections = recommendLocationVehicles(vehicles, { search, category })

  useEffect(() => {
    if (!selectedShopId) return undefined
    const controller = new AbortController()
    const shopId = String(selectedShopId)
    fetch(`/api/vehicles/?shop_id=${encodeURIComponent(shopId)}&include_unavailable=true`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'This shop’s vehicles could not be loaded.')
        return data
      })
      .then((data) => { if (!controller.signal.aborted) setShopVehiclesResponse({ shopId, vehicles: data, error: '' }) })
      .catch((error) => { if (!controller.signal.aborted && error.name !== 'AbortError') setShopVehiclesResponse({ shopId, vehicles: [], error: error.message }) })
    return () => controller.abort()
  }, [selectedShopId])

  const selectedShopVehicles = shopVehiclesResponse.shopId === String(selectedShopId) ? shopVehiclesResponse.vehicles : []
  const shopVehicleCategories = [...new Set(selectedShopVehicles.map((vehicle) => vehicle.category).filter(Boolean))]

  useEffect(() => {
    if (!loadingShops && selectedShopId && !locatedShopIds.split(',').includes(String(selectedShopId))) onSelectShop(null)
  }, [locatedShopIds, loadingShops, onSelectShop, selectedShopId])

  if (compact) return <section className="market-location-card" aria-label="Find best matches near me">
    <div className="market-location-card-heading"><span className="market-location-card-icon"><LocateFixed aria-hidden="true" /></span><h2>Find Best Matches Near Me</h2></div>
    <button type="button" className="market-location-button" onClick={requestLocation} disabled={busy}><LocateFixed aria-hidden="true" />{busy ? 'Finding your location…' : 'Use My Current Location'}</button>
    <p className="market-location-description">Discover available vehicles near you.</p>
    {location && <>
      <p className="market-location-temporary"><MapPin aria-hidden="true" />Your location is used for this visit only.</p>
      <label className="market-radius-control">Search radius<select value={radiusKm} onChange={(event) => onRadiusChange(Number(event.target.value))}><option value={5}>5 km</option><option value={10}>10 km</option><option value={20}>20 km</option><option value={50}>50 km</option></select></label>
      {loadingShops && <p className="market-state" role="status">Finding nearby rental shops…</p>}{shopError && <p className="market-location-message market-error" role="alert">{shopError}</p>}
      {!loadingShops && !shopError && shops.length > 0 && <div className="market-mini-map"><LocationMap shops={shops} center={mapCenter} zoom={12} customerLocation={location} selectedShopId={selectedShopId} onShopSelect={onSelectShop} /></div>}
      {!loadingShops && !shopError && !shops.length && <p className="market-location-message">No nearby rental shops have shared a map location.</p>}{message && <p className="market-location-message" role="status">{message}</p>}
      <button type="button" className="market-clear-location" onClick={() => { onLocationChange(null); onSelectShop(null); setMessage('') }}>Clear nearby results</button>
    </>}
    {message && <p className="market-location-message" role="status">{message}</p>}
  </section>

  return <section className="market-map-panel" aria-label="Explore shops on map">
    <div className="market-map-toolbar"><div><h2>{location ? `Shops within ${radiusKm} km` : 'Rental shops'}</h2><p>{loadingShops ? 'Loading shop locations…' : `${shops.length} ${shops.length === 1 ? 'shop' : 'shops'} on the map`}</p></div><div><button type="button" className="market-location-button" onClick={requestLocation} disabled={busy}><LocateFixed aria-hidden="true" />{busy ? 'Finding you…' : location?.source === 'device' ? 'Update my location' : 'Use my location'}</button><button type="button" className="market-map-toggle" onClick={() => { if (!location) onLocationChange({ latitude: 27.7172, longitude: 85.324, label: 'Selected map location', source: 'manual' }); setMessage('Choose or move the pin to set a temporary location.') }}>{location?.source === 'manual' ? 'Change location' : 'Select on map'}</button>{location && <button type="button" className="market-map-toggle" onClick={() => { onLocationChange(null); setMessage('Location filter cleared. Showing all vehicles.') }}>Clear location</button>}<button type="button" className="market-map-toggle" onClick={onClose}>View list</button></div></div>
    {message && <p className="market-location-message" role="status">{message}</p>}
    {shopError && <p className="market-location-message market-error" role="alert">{shopError}</p>}
    {location && <div className="market-current-location"><MapPin aria-hidden="true" /><span><strong>Selected location</strong>{location.label || `${Number(location.latitude).toFixed(5)}, ${Number(location.longitude).toFixed(5)}`} · temporary for this visit</span><button type="button" onClick={() => { onLocationChange({ latitude: location.latitude, longitude: location.longitude, label: 'Selected map location', source: 'manual' }); setMessage('Drag the pin or choose a different point on the map.') }}>Change</button></div>}
    {location && <label className="market-radius-control">Search radius<select value={radiusKm} onChange={(event) => onRadiusChange(Number(event.target.value))}><option value={5}>5 km</option><option value={10}>10 km</option><option value={20}>20 km</option><option value={50}>50 km</option></select></label>}
    <div className="market-mobile-pane-toggle"><button type="button" className={mobilePane === 'map' ? 'is-active' : ''} onClick={() => setMobilePane('map')}>Map</button><button type="button" className={mobilePane === 'list' ? 'is-active' : ''} onClick={() => setMobilePane('list')}>Nearby vehicles</button></div>
    <div className="market-discovery-split">
      <div className={`market-discovery-map${mobilePane === 'list' ? ' is-mobile-hidden' : ''}`}><LocationMap shops={shops} center={mapCenter} zoom={location || selectedShop ? 13 : 11} selection={location && location.source !== 'device' ? location : null} customerLocation={location?.source === 'device' ? location : null} canSelect={Boolean(location && location.source !== 'device')} onSelect={chooseManual} selectedShopId={selectedShopId} onShopSelect={onSelectShop} /></div>
      <div className={`market-nearby-results${mobilePane === 'map' ? ' is-mobile-hidden' : ''}`}>
        {loadingVehicles ? <p className="market-state" role="status">Loading nearby vehicles…</p> : vehicleError ? <p className="market-state market-error" role="alert">{vehicleError}</p> : recommendationSections.length ? recommendationSections.map((section) => <section className="market-recommendation-group" key={section.key}><div className="market-nearby-results-heading"><h3>{section.title}</h3><span>{section.vehicles.length}</span></div><div className="market-vehicle-grid">{section.vehicles.map((vehicle) => <div className="market-nearby-vehicle" key={vehicle.id}><VehicleCard vehicle={vehicle} navigate={navigate} showLocation onHighlightShop={onSelectShop} selectedShopId={selectedShopId} /><button type="button" className="market-show-shop" onClick={() => onSelectShop(vehicle.shop.id)}>Show shop on map</button></div>)}</div></section>) : <div className="market-empty"><h3>{vehicles.length ? 'No available vehicles match these filters' : location ? `No vehicles within ${radiusKm} km` : 'No vehicle locations available'}</h3><p>{vehicles.length ? 'Unavailable vehicles are excluded from recommendations. Clear the availability option or adjust your search.' : location ? 'Try a larger radius or choose another location.' : 'Use a location to find nearby rentals, or return to the full vehicle list.'}</p>{location && <button type="button" onClick={() => onRadiusChange(radiusKm < 50 ? (radiusKm === 5 ? 10 : radiusKm === 10 ? 20 : 50) : 50)}>Expand search radius</button>}</div>}
      </div>
    </div>
    {!loadingShops && shops.length > 0 && <section className="market-closest-shops" aria-labelledby="market-closest-shops-title"><div className="market-nearby-results-heading"><h3 id="market-closest-shops-title">{location ? 'Closest rental shops' : 'Rental shops with map locations'}</h3><span>{shops.length} on map</span></div><div className="market-closest-shop-list">{(location ? [...shops].sort((a, b) => Number(a.distance_km ?? Infinity) - Number(b.distance_km ?? Infinity)) : shops).slice(0, 6).map((shop) => <article key={shop.id} className={String(selectedShopId) === String(shop.id) ? 'is-selected' : ''}><button type="button" className="market-shop-select" onClick={() => onSelectShop(shop.id)}><strong>{shop.shop_name}</strong><span>{shop.address || 'Address not provided'}{shop.distance_km != null && ` · ${formatDistance(shop.distance_km)} away`}</span></button><a href={getShopDirectionsUrl(shop)} target="_blank" rel="noreferrer">Directions</a></article>)}</div></section>}
    {selectedShop && <section className="market-shop-detail" aria-labelledby="market-selected-shop-title"><div className="market-shop-detail-heading"><div><p className="market-eyebrow">RENTAL PARTNER</p><h3 id="market-selected-shop-title">{selectedShop.shop_name}</h3></div><button type="button" onClick={() => onSelectShop(null)} aria-label="Close shop details">×</button></div><p className="market-shop-address">{selectedShop.address || 'Address not provided'}{selectedShop.distance_km != null && ` · ${formatDistance(selectedShop.distance_km)} away`}</p><p className="market-shop-pin-note">Map pin shared by the rental partner; confirm the exact pickup point with the shop.</p>{selectedShop.contact_number && <a className="market-shop-contact" href={`tel:${selectedShop.contact_number}`}>{selectedShop.contact_number}</a>}{shopVehicleCategories.length > 0 && <div className="market-shop-categories" aria-label="Vehicle categories">{shopVehicleCategories.map((name) => <span key={name}>{name}</span>)}</div>}<div className="market-nearby-results-heading"><h4>Vehicles at this shop</h4><span>{shopVehiclesResponse.shopId === String(selectedShop.id) ? selectedShopVehicles.length : '…'}</span></div>{shopVehiclesResponse.shopId !== String(selectedShop.id) ? <p className="market-state" role="status">Loading shop vehicles…</p> : shopVehiclesResponse.error ? <p className="market-state market-error" role="alert">{shopVehiclesResponse.error}</p> : selectedShopVehicles.length ? <div className="market-vehicle-grid">{selectedShopVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} navigate={navigate} showLocation />)}</div> : <p className="market-state">This shop has no active vehicle listings.</p>}<a className="market-directions-button" href={getShopDirectionsUrl(selectedShop)} target="_blank" rel="noreferrer">Get directions</a></section>}
    {!loadingShops && !shopError && !shops.length && <p className="market-location-message">No shops with vehicles in these results have shared a map location.</p>}
  </section>
}

export function ListingPage({ user = null, accessToken = null, onLogout = () => {}, onSwitchAccount = () => {}, navigate = () => {}, location, setLocation, radiusKm = 10, setRadiusKm = () => {} }) {
  const [vehicleResponse, setVehicleResponse] = useState({ key: null, vehicles: [], error: '' })
  const [filterValidationError, setFilterValidationError] = useState('')
  const initialQuery = new URLSearchParams(window.location.search)
  const [searchInput, setSearchInput] = useState(initialQuery.get('search') || '')
  const [search, setSearch] = useState(initialQuery.get('search') || '')
  const [category, setCategory] = useState(initialQuery.get('category') || '')
  const [categoryInput, setCategoryInput] = useState(initialQuery.get('category') || '')
  const [minimumPriceInput, setMinimumPriceInput] = useState(initialQuery.get('daily_price__gte') || '0')
  const [maximumPriceInput, setMaximumPriceInput] = useState(initialQuery.get('daily_price__lte') || String(MAX_DAILY_PRICE))
  const [minimumPrice, setMinimumPrice] = useState(initialQuery.get('daily_price__gte') || '')
  const [maximumPrice, setMaximumPrice] = useState(initialQuery.get('daily_price__lte') || '')
  const [refresh, setRefresh] = useState(0)
  const [applyingFilters, setApplyingFilters] = useState(false)
  const [locationQuery, setLocationQuery] = useState('')
  const [locationResults, setLocationResults] = useState([])
  const [locationSearchBusy, setLocationSearchBusy] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [nearestLocationBusy, setNearestLocationBusy] = useState(false)
  const requestedSort = initialQuery.get('sort') || 'default'
  const [sort, setSort] = useState(requestedSort === 'nearest' && !location ? 'default' : requestedSort)
  const [selectedShopId, setSelectedShopId] = useState(null)
  const initialStartDate = initialQuery.get('starts_at') ? new Date(initialQuery.get('starts_at')) : null
  const initialEndDate = initialQuery.get('ends_at') ? new Date(initialQuery.get('ends_at')) : null
  const initialStartInput = initialStartDate && !Number.isNaN(initialStartDate.getTime()) ? localDateTime(initialStartDate) : ''
  const initialEndInput = initialEndDate && !Number.isNaN(initialEndDate.getTime()) ? localDateTime(initialEndDate) : ''
  const [startsAtInput, setStartsAtInput] = useState(initialStartInput)
  const [endsAtInput, setEndsAtInput] = useState(initialEndInput)
  const [startsAt, setStartsAt] = useState(initialStartInput)
  const [endsAt, setEndsAt] = useState(initialEndInput)
  const applyingFiltersRef = useRef(false)

  const vehicleParams = new URLSearchParams()
  if (search) vehicleParams.set('search', search)
  if (category) vehicleParams.set('category', category)
  if (minimumPrice) vehicleParams.set('daily_price__gte', minimumPrice)
  if (maximumPrice) vehicleParams.set('daily_price__lte', maximumPrice)
  if (location) {
    vehicleParams.set('latitude', location.latitude)
    vehicleParams.set('longitude', location.longitude)
    vehicleParams.set('radius_km', radiusKm)
  }
  if (sort !== 'default') vehicleParams.set('sort', sort)
  if (startsAt && endsAt) {
    vehicleParams.set('starts_at', new Date(startsAt).toISOString())
    vehicleParams.set('ends_at', new Date(endsAt).toISOString())
  }
  const vehicleQuery = vehicleParams.toString()
  const vehicleRequestKey = `${vehicleQuery}|${refresh}`
  const loading = vehicleResponse.key !== vehicleRequestKey
  const vehicles = loading ? [] : vehicleResponse.vehicles
  const error = loading ? '' : vehicleResponse.error

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    fetch(`/api/vehicles/${vehicleQuery ? `?${vehicleQuery}` : ''}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Vehicles could not be loaded.')
        return data
      })
      .then((data) => { if (active) setVehicleResponse({ key: vehicleRequestKey, vehicles: data, error: '' }) })
      .catch((requestError) => { if (active && requestError.name !== 'AbortError') setVehicleResponse({ key: vehicleRequestKey, vehicles: [], error: requestError.message }) })
      .finally(() => {
        if (active) {
          setApplyingFilters(false)
          applyingFiltersRef.current = false
        }
      })
    return () => { active = false; controller.abort() }
  }, [vehicleQuery, vehicleRequestKey])

  useEffect(() => {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (category) params.set('category', category)
    if (minimumPrice) params.set('daily_price__gte', minimumPrice)
    if (maximumPrice) params.set('daily_price__lte', maximumPrice)
    if (startsAt && endsAt) {
      params.set('starts_at', new Date(startsAt).toISOString())
      params.set('ends_at', new Date(endsAt).toISOString())
    }
    if (sort !== 'default') params.set('sort', sort)
    const query = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
  }, [category, endsAt, maximumPrice, minimumPrice, search, sort, startsAt])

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
    setFilterValidationError('')
    const minimum = minimumPriceInput === '' ? '' : String(Math.min(Number(minimumPriceInput), MAX_DAILY_PRICE))
    const maximum = maximumPriceInput === '' || Number(maximumPriceInput) >= MAX_DAILY_PRICE ? '' : String(Number(maximumPriceInput))
    if (Boolean(startsAtInput) !== Boolean(endsAtInput)) {
      setFilterValidationError('Choose both rental start and end dates, or leave both empty.')
      setApplyingFilters(false)
      applyingFiltersRef.current = false
      return
    }
    if (startsAtInput && new Date(endsAtInput) <= new Date(startsAtInput)) {
      setFilterValidationError('Choose a rental end time after the start time.')
      setApplyingFilters(false)
      applyingFiltersRef.current = false
      return
    }
    setSearch(nextSearch)
    setCategory(categoryInput)
    setMinimumPrice(minimum && Number(minimum) > 0 ? minimum : '')
    setMaximumPrice(maximum)
    setStartsAt(startsAtInput)
    setEndsAt(endsAtInput)
    setRefresh((current) => current + 1)
  }

  function resetFilters() {
    if (applyingFiltersRef.current) return
    applyingFiltersRef.current = true
    setApplyingFilters(true)
    setFilterValidationError('')
    setSearchInput('')
    setSearch('')
    setCategoryInput('')
    setCategory('')
    setMinimumPriceInput('0')
    setMaximumPriceInput(String(MAX_DAILY_PRICE))
    setMinimumPrice('')
    setMaximumPrice('')
    setLocation(null)
    setLocationQuery('')
    setLocationResults([])
    setLocationError('')
    setRadiusKm(10)
    setSort('default')
    setSelectedShopId(null)
    setStartsAtInput('')
    setEndsAtInput('')
    setStartsAt('')
    setEndsAt('')
    setRefresh((current) => current + 1)
  }

  async function searchLocation() {
    if (!locationQuery.trim() || locationSearchBusy) return
    setLocationSearchBusy(true); setLocationError(''); setLocationResults([])
    try {
      const response = await fetch(`/api/auth/geocode/?q=${encodeURIComponent(locationQuery.trim())}`)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || 'Location search is temporarily unavailable.')
      setLocationResults(data)
      if (!data.length) setLocationError('No matching addresses found. You can select a location on the map instead.')
    } catch (requestError) { setLocationError(requestError.message) } finally { setLocationSearchBusy(false) }
  }

  function selectAddress(result) {
    setLocation({ latitude: Number(result.lat), longitude: Number(result.lon), label: result.display_name, source: 'address' })
    setLocationQuery(result.display_name)
    setLocationResults([])
    setLocationError('')
    setSelectedShopId(null)
  }

  function selectSort(value) {
    if (value !== 'nearest' || location) {
      setSort(value)
      return
    }

    if (!navigator.geolocation) {
      setLocationError('Location services are unavailable in this browser. Search for a shop or address to sort by distance.')
      return
    }

    setNearestLocationBusy(true)
    setLocationError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ latitude: coords.latitude, longitude: coords.longitude, label: 'Current location', source: 'device' })
        setLocationQuery('Current location')
        setSelectedShopId(null)
        setSort('nearest')
        setNearestLocationBusy(false)
      },
      (error) => {
        const messages = {
          1: 'Location permission was denied. Allow location access in your browser, or search for a shop or address.',
          2: 'Your location could not be determined. Try again or search for a shop or address.',
          3: 'Finding your location took too long. Try again or search for a shop or address.',
        }
        setLocationError(messages[error.code] || 'Your location could not be determined. Try again or search for a shop or address.')
        setNearestLocationBusy(false)
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  const hasSelectedFilters = Boolean(search.trim() || category || minimumPrice || maximumPrice || location || startsAt || endsAt || sort !== 'default')
  const activeFilterLabels = [search && `Search: ${search}`, category && `Type: ${category}`, minimumPrice && `Min NPR ${minimumPrice}`, maximumPrice && `Max NPR ${maximumPrice}`, location && `Within ${radiusKm} km of ${location.label || 'selected location'}`, startsAt && 'Rental dates', sort !== 'default' && `Sort: ${sort.replace('_', ' ')}`].filter(Boolean)
  const sortedVehicles = sort === 'default' ? [...vehicles].sort((first, second) => location ? Number(first.distance_km ?? Infinity) - Number(second.distance_km ?? Infinity) || first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }) : first.name.localeCompare(second.name, undefined, { sensitivity: 'base' })) : vehicles

  return <MarketplaceLayout user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate}><main className="vehicle-marketplace">
    <section className="market-results">
      <aside className="market-filter-sidebar" aria-label="Vehicle search and filters">
        <div className="market-filter-card">
        <form className="market-filters" onSubmit={submitSearch}>
        <label className="market-category-select">
          <span>Vehicle type</span>
          <select value={categoryInput} onChange={(event) => setCategoryInput(event.target.value)}><option value="">All vehicle types</option><option value="motorcycle">Motorcycles</option><option value="scooter">Scooters</option><option value="car">Cars</option><option value="suv">SUVs</option></select>
        </label>
        <label className="market-category-select market-sort-control"><span>Sort by</span><select value={sort} disabled={nearestLocationBusy} onChange={(event) => selectSort(event.target.value)}><option value="default">Default order</option><option value="relevance">Most relevant</option><option value="price_asc">Lowest price</option><option value="price_desc">Highest price</option><option value="nearest">{nearestLocationBusy ? 'Getting your location…' : 'Nearest first'}</option></select></label>
        <div className="market-location-search-control"><label htmlFor="market-location-query">Shop or address</label><div className="market-search-field"><input id="market-location-query" value={locationQuery} onChange={(event) => setLocationQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); searchLocation() } }} placeholder="Search a city or neighborhood" /><button className="market-search-submit" type="button" onClick={searchLocation} disabled={!locationQuery.trim() || locationSearchBusy} aria-label="Search locations">{locationSearchBusy ? <LoaderCircle className="location-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}</button></div>{locationResults.length > 0 && <ul className="market-location-results">{locationResults.map((result) => <li key={`${result.place_id}-${result.lat}`}><button type="button" onClick={() => selectAddress(result)}><MapPin aria-hidden="true" /><span>{result.display_name}</span></button></li>)}</ul>}{locationError && <p role="alert">{locationError}</p>}{location && <button type="button" className="market-clear-location" onClick={() => { setLocation(null); setLocationQuery(''); setSelectedShopId(null); if (sort === 'nearest') setSort('default') }}>Clear location filter</button>}</div>
        <div className="market-rental-dates"><label>Pickup<input type="datetime-local" value={startsAtInput} onChange={(event) => setStartsAtInput(event.target.value)} /></label><label>Return<input type="datetime-local" value={endsAtInput} onChange={(event) => setEndsAtInput(event.target.value)} /></label></div>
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
        </div>
      </aside>
      <div className="market-listings">
        {activeFilterLabels.length > 0 && <div className="market-active-filters" aria-label="Active filters">{activeFilterLabels.map((label) => <span key={label}>{label}</span>)}<button type="button" onClick={resetFilters}>Clear all</button></div>}
        {filterValidationError && <p className="market-state market-error" role="alert">{filterValidationError}</p>}
        <p className="market-count">{loading ? 'Loading vehicles…' : `${sortedVehicles.length} ${sortedVehicles.length === 1 ? 'vehicle' : 'vehicles'} found`}</p>{error ? <p className="market-state market-error" role="alert">{error}</p> : loading ? <p className="market-state" role="status">Loading available vehicles…</p> : sortedVehicles.length ? <div className="market-vehicle-grid">{sortedVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} navigate={navigate} showLocation={Boolean(location)} onHighlightShop={setSelectedShopId} selectedShopId={selectedShopId} />)}</div> : <div className="market-empty"><h2>{location ? `No vehicles within ${radiusKm} km` : 'No vehicles found'}</h2><p>{location ? 'Try a larger radius, choose another location, or clear the location filter.' : 'Try a different search or category.'}</p><button type="button" onClick={resetFilters}>Clear filters</button></div>}
      </div>
    </section>
  </main></MarketplaceLayout>
}

function DetailPage({ vehicleId, user, accessToken, onLogout, onSwitchAccount, navigate }) {
  const [vehicle, setVehicle] = useState(null)
  const [loadedVehicleId, setLoadedVehicleId] = useState(null)
  const [recommendedVehicles, setRecommendedVehicles] = useState([])
  const [recommendationsLoadedFor, setRecommendationsLoadedFor] = useState(null)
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
    fetch(`/api/vehicles/?${params}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.detail || 'Similar vehicles could not be loaded.')
        return data
      })
      .then((data) => {
        if (active) {
          setRecommendedVehicles(data.filter((item) => String(item.id) !== String(vehicle.id)).slice(0, 4))
          setRecommendationsLoadedFor(String(vehicle.id))
        }
      })
      .catch(() => { if (active) { setRecommendedVehicles([]); setRecommendationsLoadedFor(String(vehicle.id)) } })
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
  const specifications = [
    ['Model', vehicle.model],
    ['Registration number', vehicle.registration_number],
    ['Fuel type', vehicle.fuel_type],
    ['Transmission', vehicle.transmission],
    ['Seating capacity', vehicle.seating_capacity],
    ...Object.entries(vehicle.specifications || {}),
  ].filter(([, value]) => value !== null && value !== undefined && value !== '')
  const recommendationsLoading = recommendationsLoadedFor !== String(vehicle.id)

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
          <section className="vehicle-gallery-overview" aria-label="Vehicle overview"><div className="vehicle-gallery-overview-title"><p className="market-eyebrow">VEHICLE OVERVIEW</p></div><p className="vehicle-gallery-description">{vehicle.description || 'The rental partner has not added a description for this vehicle yet.'}</p></section>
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
  const [discoveryLocation, setDiscoveryLocation] = useState(null)
  const [discoveryRadiusKm, setDiscoveryRadiusKm] = useState(10)
  return vehicleId
    ? <DetailPage key={vehicleId} vehicleId={vehicleId} user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} />
    : <ListingPage user={user} accessToken={accessToken} onLogout={onLogout} onSwitchAccount={onSwitchAccount} navigate={navigate} location={discoveryLocation} setLocation={setDiscoveryLocation} radiusKm={discoveryRadiusKm} setRadiusKm={setDiscoveryRadiusKm} />
}
