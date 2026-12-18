import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ListingPage } from './VehicleMarketplace.jsx'

vi.mock('./LandingPage.jsx', () => ({ LandingNavigation: () => null }))
vi.mock('../components/LocationMapView.jsx', () => ({
  default: ({ canSelect, onSelect }) => <div data-testid="discovery-map">{canSelect && <button type="button" onClick={() => onSelect({ latitude: 27.72, longitude: 85.33 })}>Choose map position</button>}</div>,
}))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function MarketplaceHarness() {
  const [location, setLocation] = useState(null)
  const [radiusKm, setRadiusKm] = useState(10)
  return <ListingPage location={location} setLocation={setLocation} radiusKm={radiusKm} setRadiusKm={setRadiusKm} />
}

describe('Vehicle discovery filters', () => {
  it('combines marketplace filters with address radius and the integrated map without a map mode switch', async () => {
    const fetchMock = vi.fn(async (input) => {
      const url = String(input)
      if (url.includes('/api/auth/geocode/')) return { ok: true, json: async () => [{ place_id: 7, lat: '27.7172', lon: '85.324', display_name: 'Thamel, Kathmandu' }] }
      if (url.includes('/api/auth/shops/locations/')) return { ok: true, json: async () => [{ id: 9, shop_name: 'Green Rentals', address: 'Thamel', latitude: 27.71, longitude: 85.32 }] }
      return { ok: true, json: async () => [] }
    })
    global.fetch = fetchMock
    render(<MarketplaceHarness />)

    fireEvent.change(screen.getByLabelText('Search vehicles by make, model or brand'), { target: { value: 'Honda' } })
    fireEvent.change(screen.getByLabelText('Vehicle type'), { target: { value: 'car' } })
    fireEvent.change(screen.getByLabelText('Minimum daily price'), { target: { value: '1500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('search=Honda') && String(url).includes('category=car') && String(url).includes('daily_price__gte=1500'))).toBe(true))

    fireEvent.change(screen.getByLabelText('Shop or address'), { target: { value: 'Thamel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search locations' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Thamel, Kathmandu' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('latitude=27.7172') && String(url).includes('radius_km=10') && String(url).includes('search=Honda'))).toBe(true))

    fireEvent.change(screen.getByLabelText('Search radius'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'nearest' } })
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('radius_km=20') && String(url).includes('sort=nearest'))).toBe(true))
    expect(screen.getByTestId('discovery-map')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clear nearby results' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Map' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeTruthy()
  })
})
