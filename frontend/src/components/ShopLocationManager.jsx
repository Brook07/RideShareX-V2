import { useEffect, useState } from 'react'
import { Check, LoaderCircle, MapPin, Search } from 'lucide-react'
import LocationMap from './LocationMapView.jsx'

const initialCenter = [27.7172, 85.324]

async function readResponse(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.detail || 'The location request could not be completed.')
  return data
}

export default function ShopLocationManager({ accessToken }) {
  const [selection, setSelection] = useState(null)
  const [center, setCenter] = useState(initialCenter)
  const [query, setQuery] = useState('')
  const [addressText, setAddressText] = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/auth/shops/location/', { headers: { Authorization: `Bearer ${accessToken}` } })
      .then(readResponse)
      .then(({ shop: loaded }) => {
        if (!active) return
        setAddressText(loaded.address || '')
        if (loaded.latitude != null && loaded.longitude != null) {
          const next = { latitude: Number(loaded.latitude), longitude: Number(loaded.longitude), label: loaded.address }
          setSelection(next)
          setCenter([next.latitude, next.longitude])
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
    return () => { active = false }
  }, [accessToken])

  async function searchAddress(event) {
    event.preventDefault()
    const text = query.trim()
    if (!text || busy) return
    setBusy(true); setError(''); setNotice(''); setResults([])
    try {
      const data = await readResponse(await fetch(`/api/auth/geocode/?q=${encodeURIComponent(text)}`))
      setResults(data)
      if (!data.length) setNotice('No matching addresses found. You can choose the point directly on the map.')
    } catch (requestError) { setError(requestError.message) } finally { setBusy(false) }
  }

  async function selectPoint(point, label = '') {
    const latitude = Number(Number(point.latitude).toFixed(6))
    const longitude = Number(Number(point.longitude).toFixed(6))
    setSelection({ latitude, longitude, label })
    setAddressText(label || '')
    setCenter([latitude, longitude]); setResults([]); setNotice(''); setError('')
    if (label) return
    setBusy(true)
    try {
      const data = await readResponse(await fetch('/api/auth/geocode/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ latitude, longitude }) }))
      if (data.display_name) { setSelection({ latitude, longitude, label: data.display_name }); setAddressText(data.display_name) }
    } catch (requestError) { setError(requestError.message) } finally { setBusy(false) }
  }

  async function saveLocation() {
    if (!selection || saving) return
    setSaving(true); setError(''); setNotice('')
    try {
      const address = addressText.trim()
      if (!address) throw new Error('Enter the shop address before saving the map pin.')
      const data = await readResponse(await fetch('/api/auth/shops/location/', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: selection.latitude, longitude: selection.longitude, address }),
      }))
      setAddressText(data.shop.address)
      setSelection({ ...selection, label: data.shop.address })
      setNotice('Shop location saved.')
    } catch (requestError) { setError(requestError.message) } finally { setSaving(false) }
  }

  return <section className="shop-location-card" aria-labelledby="shop-location-title">
    <header><div className="shop-location-icon"><MapPin aria-hidden="true" /></div><div><h2 id="shop-location-title">Shop location</h2><p>Pin your shop so customers can find it on the map.</p></div></header>
    <form className="shop-location-search" onSubmit={searchAddress}><label htmlFor="shop-address-search">Search address</label><div><input id="shop-address-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Street, area or landmark" maxLength={255} /><button type="submit" disabled={busy || !query.trim()}>{busy ? <LoaderCircle className="location-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}<span>{busy ? 'Searching…' : 'Search'}</span></button></div></form>
    {results.length > 0 && <ul className="shop-location-results" aria-label="Address results">{results.map((result) => <li key={`${result.place_id}-${result.lat}`}><button type="button" onClick={() => selectPoint({ latitude: result.lat, longitude: result.lon }, result.display_name)}><MapPin aria-hidden="true" /><span>{result.display_name}</span></button></li>)}</ul>}
    {error && <p className="shop-location-feedback is-error" role="alert">{error}</p>}{notice && <p className="shop-location-feedback" role="status">{notice}</p>}
    <label className="shop-location-address-label">Shop address<input maxLength={255} value={addressText} onChange={(event) => setAddressText(event.target.value)} placeholder="Enter the customer-facing shop address" /></label>
    <LocationMap center={center} selection={selection} canSelect onSelect={selectPoint} zoom={selection ? 16 : 13} />
    <div className="shop-location-footer"><p>{selection ? <><strong>{addressText || 'Selected map point'}</strong><span>{selection.latitude.toFixed(6)}, {selection.longitude.toFixed(6)}</span></> : 'Search for an address or select the shop entrance on the map.'}</p><button type="button" disabled={!selection || !addressText.trim() || saving || busy} onClick={saveLocation}>{saving ? <><LoaderCircle className="location-spin" aria-hidden="true" /> Saving…</> : <><Check aria-hidden="true" /> Save location</>}</button></div>
    <small className="shop-location-attribution">Map data © OpenStreetMap contributors</small>
  </section>
}
