import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import LocationMap from './LocationMap.jsx'

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: ({ attribution }) => <div data-testid="map-attribution">{attribution}</div>,
  Marker: ({ position, draggable, eventHandlers, children, icon }) => <div data-testid="map-marker" data-position={position.join(',')} data-draggable={String(Boolean(draggable))} data-icon={icon?.options?.className}>
    <button type="button" onClick={() => eventHandlers?.click?.()}>Select marker</button><button type="button" onClick={() => eventHandlers?.dragend?.({ target: { getLatLng: () => ({ lat: 27.72, lng: 85.33 }) } })}>Move pin</button>{children}
  </div>,
  Popup: ({ children }) => <div>{children}</div>,
  useMap: () => ({ setView: vi.fn(), fitBounds: vi.fn() }),
  useMapEvents: () => null,
}))

afterEach(cleanup)

describe('LocationMap', () => {
  it('renders attributed shop markers and reports a dragged selection', () => {
    const onSelect = vi.fn()
    const onShopSelect = vi.fn()
    render(<LocationMap shops={[{ id: 1, shop_name: 'Valley Rentals', address: 'Thamel', latitude: '27.70', longitude: '85.31', available_vehicle_count: 3, distance_km: 2.4 }]} selection={{ latitude: 27.71, longitude: 85.32 }} canSelect onSelect={onSelect} onShopSelect={onShopSelect} />)

    expect(screen.getByText('Valley Rentals')).toBeTruthy()
    expect(screen.getByText(/available vehicles/).textContent).toContain('3')
    expect(screen.getByText(/km away/).textContent).toContain('2.4')
    expect(screen.getByRole('link', { name: 'Get directions' }).getAttribute('href')).toContain('openstreetmap.org/directions')
    expect(screen.getByRole('link', { name: 'Get directions' }).parentElement.textContent).toContain('Shop-provided map pin')
    expect(screen.getByTestId('map-attribution').textContent).toContain('OpenStreetMap contributors')
    expect(screen.getAllByTestId('map-marker')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Select marker' })[0])
    expect(onShopSelect).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getAllByRole('button', { name: 'Move pin' })[1])
    expect(onSelect).toHaveBeenCalledWith({ latitude: 27.72, longitude: 85.33 })
  })
})
