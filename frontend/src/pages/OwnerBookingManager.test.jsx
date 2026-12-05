import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import OwnerBookingManager from './OwnerBookingManager.jsx'

const approvedBooking = {
  id: 21,
  vehicle: { name: 'Duke 250', brand: 'KTM', image: null, model: 'Duke 250' },
  customer_name: 'Rider One',
  customer_email: 'rider@example.com',
  shop_name: 'Banepa Vehicle Rental',
  starts_at: '2026-12-10T09:00:00Z',
  ends_at: '2026-12-12T09:00:00Z',
  status: 'approved',
  payment_status: 'PENDING',
  payment_expires_at: '2026-12-05T05:00:00Z',
  quoted_price: '5000.00',
}

const confirmedBooking = {
  ...approvedBooking,
  id: 22,
  vehicle: { name: 'Civic', brand: 'Honda', image: null, model: 'Civic' },
  status: 'confirmed',
  payment_status: 'SUCCESS',
}

describe('OwnerBookingManager payment-pending state', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('separates approved bookings from upcoming confirmed rentals', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => String(url).includes('/api/bookings/owner/')
        ? [approvedBooking, confirmedBooking]
        : [],
    })))

    render(<OwnerBookingManager accessToken="token" onBack={vi.fn()} />)

    const awaitingSection = (await screen.findByRole('heading', { name: 'Awaiting customer payment' })).closest('section')
    const upcomingSection = screen.getByRole('heading', { name: 'Upcoming rentals' }).closest('section')
    expect(within(awaitingSection).getByRole('heading', { name: 'Duke 250' })).toBeInTheDocument()
    expect(within(awaitingSection).getByText(/Payment due/)).toBeInTheDocument()
    expect(within(upcomingSection).getByRole('heading', { name: 'Civic' })).toBeInTheDocument()
    expect(within(upcomingSection).queryByRole('heading', { name: 'Duke 250' })).not.toBeInTheDocument()
  })
})