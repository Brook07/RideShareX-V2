function normalizedText(value) {
  return String(value || '').trim().toLocaleLowerCase()
}

export function formatDistance(distanceKm) {
  if (distanceKm === null || distanceKm === undefined || distanceKm === '') return null
  const value = Number(distanceKm)
  if (!Number.isFinite(value) || value < 0) return null
  return value < 1 ? `${Math.round(value * 1000)} m` : `${value.toFixed(1)} km`
}

export function recommendLocationVehicles(vehicles, { search = '', category = '' } = {}) {
  const available = vehicles.filter((vehicle) => vehicle.is_available)
  const hasDistances = available.some((vehicle) => vehicle.distance_km != null && Number.isFinite(Number(vehicle.distance_km)))
  const maxPrice = available.reduce((maximum, vehicle) => {
    const price = Number(vehicle.daily_price || vehicle.rental_price || 0)
    return Number.isFinite(price) ? Math.max(maximum, price) : maximum
  }, 1)
  const term = normalizedText(search)
  const expectedCategory = normalizedText(category)
  const score = (vehicle) => {
    const distance = Number(vehicle.distance_km)
    const distanceScore = Number.isFinite(distance) ? Math.max(0, 1 - distance / 100) : 0.35
    const price = Number(vehicle.daily_price || vehicle.rental_price || 0)
    const priceScore = Math.max(0, 1 - price / maxPrice)
    const categoryScore = expectedCategory && normalizedText(vehicle.category) === expectedCategory ? 1 : 0
    const searchable = normalizedText(`${vehicle.name} ${vehicle.brand} ${vehicle.model}`)
    const searchScore = term && searchable.includes(term) ? 1 : 0
    return distanceScore * 0.48 + priceScore * 0.27 + categoryScore * 0.12 + searchScore * 0.13
  }
  const ranked = [...available].sort((first, second) => score(second) - score(first) || Number(first.distance_km ?? Infinity) - Number(second.distance_km ?? Infinity) || Number(first.daily_price || 0) - Number(second.daily_price || 0))
  const selected = new Set()
  const take = (items, count) => items.filter((item) => !selected.has(String(item.id))).slice(0, count).map((item) => {
    selected.add(String(item.id))
    return item
  })
  const recommended = take(ranked, 3)
  const affordable = take([...available].sort((first, second) => Number(first.daily_price || first.rental_price || 0) - Number(second.daily_price || second.rental_price || 0)), 3)
  const nearby = take([...available].filter((item) => item.distance_km != null && Number.isFinite(Number(item.distance_km))).sort((first, second) => Number(first.distance_km) - Number(second.distance_km)), 3)
  return [
    { key: 'recommended', title: search || category ? 'Recommended for your search' : hasDistances ? 'Recommended nearby' : 'Recommended vehicles', vehicles: recommended },
    { key: 'affordable', title: hasDistances ? 'Affordable nearby' : 'Affordable vehicles', vehicles: affordable },
    { key: 'nearby', title: 'Other available vehicles nearby', vehicles: hasDistances ? nearby : [] },
  ].filter((section) => section.vehicles.length)
}
