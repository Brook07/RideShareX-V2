import { describe, expect, it } from 'vitest'
import { formatDistance } from '../utils/location.js'
import { recommendLocationVehicles } from './locationRecommendations.js'

const vehicle = (id, options = {}) => ({
  id,
  name: `Vehicle ${id}`,
  brand: 'Ride',
  model: 'City',
  category: 'car',
  daily_price: id * 100,
  distance_km: id,
  is_available: true,
  ...options,
})

describe('location discovery helpers', () => {
  it('ranks available vehicles using location, price, category and search relevance without duplicates', () => {
    const vehicles = [vehicle(1, { is_available: false }), vehicle(2), vehicle(3), vehicle(4), vehicle(5), vehicle(6), vehicle(7)]
    const sections = recommendLocationVehicles(vehicles, { search: 'vehicle', category: 'car' })
    const recommended = sections.flatMap((section) => section.vehicles)

    expect(sections[0].title).toBe('Recommended for your search')
    expect(recommended.some((item) => item.id === 1)).toBe(false)
    expect(new Set(recommended.map((item) => item.id)).size).toBe(recommended.length)
    expect(recommended.length).toBe(6)
  })

  it('formats distances consistently and provides an address fallback for directions', async () => {
    const { getShopDirectionsUrl } = await import('../utils/location.js')
    expect(formatDistance(0.45)).toBe('450 m')
    expect(formatDistance(2.36)).toBe('2.4 km')
    expect(getShopDirectionsUrl({ latitude: 27.7, longitude: 85.3 })).toContain('openstreetmap.org/directions?to=')
    expect(getShopDirectionsUrl({ address: 'Thamel, Kathmandu' })).toContain('openstreetmap.org/search?query=')
    expect(getShopDirectionsUrl({})).toBeNull()
  })

  it('provides a useful non-location default without claiming vehicles are nearby', () => {
    const sections = recommendLocationVehicles([vehicle(1, { distance_km: undefined }), vehicle(2, { distance_km: undefined })])
    expect(sections.map((section) => section.title)).toEqual(['Recommended vehicles'])
  })
})
