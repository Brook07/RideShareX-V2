import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LocationDiscovery } from './VehicleMarketplace.jsx'

vi.mock('../components/LocationMapView.jsx', () => ({
  default: ({ onSelect, canSelect }) => <div data-testid="location-map">{canSelect && <button onClick={() => onSelect({ latitude: 27.7, longitude: 85.3 })}>Choose map point</button>}</div>,
}))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function LocationHarness() {
  const [location, setLocation] = useState(null)
  return <LocationDiscovery location={location} onLocationChange={setLocation} radiusKm={10} onRadiusChange={vi.fn()} vehicles={[]} loadingVehicles={false} onClose={vi.fn()} />
}

describe('LocationDiscovery', () => {
  it('requests browser location only after the customer selects the button', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
    const getCurrentPosition = vi.fn((success) => success({ coords: { latitude: 27.71, longitude: 85.32 } }))
    Object.defineProperty(global.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })
    render(<LocationHarness />)

    expect(getCurrentPosition).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Your location is shown for this visit only.')).toBeTruthy()
  })

  it('explains denied permission and allows manual map selection', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
    const getCurrentPosition = vi.fn((success, fail) => fail({ code: 1 }))
    Object.defineProperty(global.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })
    render(<LocationHarness />)

    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
    expect(await screen.findByText(/permission was denied/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Select on map' }))
    fireEvent.click(screen.getByRole('button', { name: 'Choose map point' }))
    expect(await screen.findByText('Manual location selected for this visit.')).toBeTruthy()
  })

  it('loads selected shop information and its full public vehicle list with directions', async () => {
    const shop = { id: 7, shop_name: 'Valley Rentals', address: 'Thamel', contact_number: '+977 9800000000', latitude: 27.71, longitude: 85.32, distance_km: 0.4, available_vehicle_count: 1 }
    global.fetch = vi.fn((url) => Promise.resolve({
      ok: true,
      json: async () => String(url).includes('shop_id=') ? [{ id: 41, name: 'City Car', brand: 'Ride', model: 'X', category: 'car', daily_price: '1200', is_available: true, shop, images: [] }] : [shop],
    }))
    render(<LocationDiscovery selectedShopId={7} vehicles={[]} loadingVehicles={false} />)

    expect(await screen.findByRole('heading', { name: 'Valley Rentals' })).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Vehicles at this shop' })).toBeTruthy()
    expect(await screen.findByRole('link', { name: 'Get directions' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Get directions' }).closest('section').textContent).toContain('Map pin shared by the rental partner; confirm the exact pickup point with the shop.')
    expect(await screen.findByRole('link', { name: /City Car/ })).toBeTruthy()
  })
})
