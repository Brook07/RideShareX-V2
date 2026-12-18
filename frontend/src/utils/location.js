export function getShopDirectionsUrl(shop) {
  const latitude = Number(shop?.latitude)
  const longitude = Number(shop?.longitude)
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return `https://www.openstreetmap.org/directions?to=${encodeURIComponent(`${latitude},${longitude}`)}`
  }
  const address = String(shop?.address || '').trim()
  return address ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(address)}` : null
}

export function formatDistance(distanceKm) {
  const value = Number(distanceKm)
  if (!Number.isFinite(value) || value < 0) return null
  return value < 1 ? `${Math.round(value * 1000)} m` : `${value.toFixed(1)} km`
}
