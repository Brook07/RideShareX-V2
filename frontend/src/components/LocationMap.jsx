import { useEffect } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import './LocationMap.css'
import { formatDistance, getShopDirectionsUrl } from '../utils/location.js'

const tileUrl = import.meta.env.VITE_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const mapAttribution = import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
const shopIcon = L.divIcon({ className: 'ridesharex-map-marker', html: '<span></span>', iconSize: [24, 24], iconAnchor: [12, 12] })
const shopIconSelected = L.divIcon({ className: 'ridesharex-map-marker ridesharex-map-marker-selected', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 13] })
const selectedIcon = L.divIcon({ className: 'ridesharex-map-marker ridesharex-map-marker-selected', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 13] })

function MapBehavior({ center, zoom, onSelect, canSelect, shops }) {
  const map = useMap()
  const centerLatitude = center ? Number(center[0]) : null
  const centerLongitude = center ? Number(center[1]) : null
  const shopCoordinates = shops.map((shop) => `${shop.latitude},${shop.longitude}`).join('|')
  useEffect(() => {
    if (centerLatitude !== null && centerLongitude !== null) map.setView([centerLatitude, centerLongitude], zoom, { animate: false })
    else if (shopCoordinates) {
      const bounds = shopCoordinates.split('|').map((point) => point.split(',').map(Number))
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 })
    }
  }, [centerLatitude, centerLongitude, zoom, map, shopCoordinates])
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const container = map.getContainer()
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(container)
    return () => observer.disconnect()
  }, [map])
  useMapEvents({ click(event) { if (canSelect) onSelect?.({ latitude: event.latlng.lat, longitude: event.latlng.lng }) } })
  return null
}

export default function LocationMap({ shops = [], center = null, zoom = 13, selection = null, onSelect, canSelect = false, customerLocation = null, selectedShopId = null, onShopSelect, className = '' }) {
  const validSelection = selection && Number.isFinite(Number(selection.latitude)) && Number.isFinite(Number(selection.longitude))
  return <div className={`ridesharex-map ${canSelect ? 'ridesharex-map-selectable' : ''} ${className}`}>
    <MapContainer center={center || [27.7172, 85.324]} zoom={zoom} scrollWheelZoom className="ridesharex-map-canvas">
      <TileLayer url={tileUrl} attribution={mapAttribution} />
      <MapBehavior center={center} zoom={zoom} onSelect={onSelect} canSelect={canSelect} shops={shops} />
      {shops.map((shop) => <Marker key={shop.id} position={[Number(shop.latitude), Number(shop.longitude)]} icon={String(selectedShopId) === String(shop.id) ? shopIconSelected : shopIcon} eventHandlers={{ click() { onShopSelect?.(shop.id) } }}>
        <Popup><strong>{shop.shop_name}</strong><br />{shop.address}{shop.distance_km != null && <><br />{formatDistance(shop.distance_km)} away</>}{shop.available_vehicle_count != null && <><br />{shop.available_vehicle_count} available vehicles</>}<br />Shop-provided map pin{getShopDirectionsUrl(shop) && <><br /><a href={getShopDirectionsUrl(shop)} target="_blank" rel="noreferrer">Get directions</a></>}</Popup>
      </Marker>)}
      {validSelection && <Marker position={[Number(selection.latitude), Number(selection.longitude)]} icon={selectedIcon} draggable={canSelect} eventHandlers={{ dragend(event) { const point = event.target.getLatLng(); onSelect?.({ latitude: point.lat, longitude: point.lng }) } }}>
        <Popup>{selection.label || 'Selected location'}</Popup>
      </Marker>}
      {customerLocation && <Marker position={[customerLocation.latitude, customerLocation.longitude]} icon={selectedIcon}><Popup>Your selected location</Popup></Marker>}
    </MapContainer>
    <span className="ridesharex-map-hint">{canSelect ? 'Click the map or drag the pin to choose a location' : 'Select a shop marker to view details'}</span>
  </div>
}
